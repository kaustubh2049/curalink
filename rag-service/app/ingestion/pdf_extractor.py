import fitz


def extract_pdf_text(file_path: str) -> dict:
    document = fitz.open(file_path)

    pages = []

    try:
        for page_number, page in enumerate(document, start=1):
            text = page.get_text("text")

            pages.append({
                "page_number": page_number,
                "text": text.strip()
            })

        return {
            "filename": document.name,
            "total_pages": len(document),
            "pages": pages
        }
    finally:
        document.close()