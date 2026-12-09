
from langchain_text_splitters import RecursiveCharacterTextSplitter


# Approximate starting configuration.
CHUNK_SIZE = 2800
CHUNK_OVERLAP = 400


def chunk_pdf_pages(
    pages: list[dict],
    document_id: str,
    filename: str
) -> list[dict]:

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", " ", ""],
        length_function=len
    )

    chunks = []

    for page in pages:
        page_number = page["page_number"]
        text = page["text"].strip()

        if not text:
            continue

        page_chunks = splitter.split_text(text)

        for index, chunk_text in enumerate(page_chunks, start=1):
            chunks.append({
                "chunk_id": f"{document_id}_p{page_number}_c{index}",
                "document_id": document_id,
                "filename": filename,
                "page_number": page_number,
                "chunk_index": index,
                "text": chunk_text
            })

    return chunks
