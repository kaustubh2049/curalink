import { lakshanOutputSchema, type LakshanOutput, type ResearchSource } from "@/server/assessments/agents/contracts";

const BASE_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const MAX_RESULTS = 5;
const REQUEST_TIMEOUT_MS = 8_000;
let lastNcbiRequestAt = 0;
let ncbiRequestTail: Promise<void> = Promise.resolve();

export class PubMedRetrievalError extends Error {
  constructor() {
    super("PubMed research retrieval failed.");
    this.name = "PubMedRetrievalError";
  }
}

export type PubMedArticle = Omit<ResearchSource, "relevanceSummary">;

function decodeXml(value: string): string {
  return value
    .replace(/&#x([\da-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 10)),
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function textContent(xml: string): string {
  return decodeXml(xml.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function capture(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? textContent(match[1]) : "";
}

function parseArticle(articleXml: string): PubMedArticle | null {
  const pmid = capture(articleXml, "PMID");
  const title = capture(articleXml, "ArticleTitle");
  if (!/^\d{1,12}$/.test(pmid) || !title) return null;

  const authorBlock = articleXml.match(/<AuthorList\b[^>]*>([\s\S]*?)<\/AuthorList>/i)?.[1] ?? "";
  const authors = [...authorBlock.matchAll(/<Author\b[^>]*>([\s\S]*?)<\/Author>/gi)]
    .map(([, author]) =>
      capture(author, "CollectiveName") ||
      [capture(author, "ForeName"), capture(author, "LastName")].filter(Boolean).join(" "),
    )
    .filter(Boolean)
    .slice(0, 20);
  const abstractBlock = articleXml.match(/<Abstract\b[^>]*>([\s\S]*?)<\/Abstract>/i)?.[1] ?? "";
  const abstract = [...abstractBlock.matchAll(/<AbstractText\b[^>]*>([\s\S]*?)<\/AbstractText>/gi)]
    .map(([, section]) => textContent(section))
    .filter(Boolean)
    .join(" ")
    .slice(0, 3000);
  const doi =
    articleXml.match(/<ArticleId\b[^>]*IdType="doi"[^>]*>([\s\S]*?)<\/ArticleId>/i)?.[1] ??
    articleXml.match(/<ELocationID\b[^>]*EIdType="doi"[^>]*>([\s\S]*?)<\/ELocationID>/i)?.[1];
  const journal = capture(articleXml, "Title");
  const articleDate = articleXml.match(/<ArticleDate\b[^>]*>([\s\S]*?)<\/ArticleDate>/i)?.[1];
  const date = articleDate || articleXml.match(/<PubDate\b[^>]*>([\s\S]*?)<\/PubDate>/i)?.[1] || "";

  return {
    title: title.slice(0, 500),
    authors,
    journal: journal.slice(0, 300),
    publicationDate: textContent(date).slice(0, 80),
    pmid,
    doi: doi ? textContent(doi).slice(0, 200) : null,
    url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    abstract,
  };
}

async function waitForNcbiSlot(): Promise<void> {
  let release!: () => void;
  const previous = ncbiRequestTail;
  ncbiRequestTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    const elapsed = Date.now() - lastNcbiRequestAt;
    if (elapsed < 400) {
      await new Promise((resolve) => setTimeout(resolve, 400 - elapsed));
    }
    lastNcbiRequestAt = Date.now();
  } finally {
    release();
  }
}

function apiParameters(): URLSearchParams {
  const params = new URLSearchParams({ tool: "CuraLinkPatientAssessment", retmode: "json" });
  const email = process.env.NCBI_EMAIL?.trim();
  const apiKey = process.env.NCBI_API_KEY?.trim();
  if (email) params.set("email", email);
  if (apiKey) params.set("api_key", apiKey);
  return params;
}

function buildQuery(lakshan: LakshanOutput): string {
  const researchTerms = lakshan.researchSearchTerms.length
    ? lakshan.researchSearchTerms
    : [
        ...lakshan.structuredSymptoms.map((item) => item.symptom),
        ...lakshan.structuredSymptoms.flatMap((item) => item.associatedSymptoms),
      ];
  const phrases = researchTerms
    .map((phrase) => phrase.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim())
    .filter(Boolean)
    .slice(0, 4);
  const unique = [...new Set(phrases)].slice(0, 3);
  if (!unique.length) return "";
  return unique.map((phrase) => `(${phrase.slice(0, 80)}[Title/Abstract])`).join(" AND ").slice(0, 500);
}

export async function retrievePubMedArticles(
  lakshan: LakshanOutput,
  fetcher: typeof fetch = fetch,
): Promise<{ query: string; articles: PubMedArticle[] }> {
  const query = buildQuery(lakshanOutputSchema.parse(lakshan));
  if (!query) return { query: "", articles: [] };

  try {
    const searchParams = apiParameters();
    searchParams.set("db", "pubmed");
    searchParams.set("term", query);
    searchParams.set("retmax", String(MAX_RESULTS));
    await waitForNcbiSlot();
    const searchResponse = await fetcher(`${BASE_URL}/esearch.fcgi?${searchParams}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "User-Agent": "CuraLink/0.1 (patient assessment; PubMed E-utilities)" },
    });
    if (!searchResponse.ok) throw new PubMedRetrievalError();
    const searchData = (await searchResponse.json()) as { esearchresult?: { idlist?: unknown } };
    const ids = searchData.esearchresult?.idlist;
    if (!Array.isArray(ids)) throw new PubMedRetrievalError();
    const pmids = ids.filter((id): id is string => typeof id === "string" && /^\d{1,12}$/.test(id)).slice(0, MAX_RESULTS);
    if (!pmids.length) return { query, articles: [] };

    const fetchParams = apiParameters();
    fetchParams.set("db", "pubmed");
    fetchParams.set("id", pmids.join(","));
    fetchParams.set("retmode", "xml");
    await waitForNcbiSlot();
    const articlesResponse = await fetcher(`${BASE_URL}/efetch.fcgi?${fetchParams}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "User-Agent": "CuraLink/0.1 (patient assessment; PubMed E-utilities)" },
    });
    if (!articlesResponse.ok) throw new PubMedRetrievalError();
    const xml = await articlesResponse.text();
    const articles = [...xml.matchAll(/<PubmedArticle\b[^>]*>([\s\S]*?)<\/PubmedArticle>/gi)]
      .map(([, article]) => parseArticle(article))
      .filter((article): article is PubMedArticle => article !== null && pmids.includes(article.pmid))
      .slice(0, MAX_RESULTS);
    return { query, articles };
  } catch {
    throw new PubMedRetrievalError();
  }
}
