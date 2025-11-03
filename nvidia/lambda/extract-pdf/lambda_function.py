"""
MyFormSnapper - PDF Text Extraction Lambda Function
Extracts text from text-based PDF files using PyPDF2
For best results, use PDFs with text layers (not scanned images)
"""

import json
import base64
import logging
from io import BytesIO
from pypdf import PdfReader

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)


def lambda_handler(event, context):
    """
    Extract text from text-based PDF files

    Expected input:
    {
        "pdfData": "base64 encoded PDF",
        "fileName": "document.pdf"
    }

    Returns:
    {
        "text": "extracted text",
        "pages": 3,
        "fileName": "document.pdf",
        "charactersExtracted": 15000,
        "extractionMethod": "PyPDF2",
        "success": true
    }
    """

    # Enable CORS
    headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,X-Api-Key',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Content-Type': 'application/json'
    }

    # Handle OPTIONS preflight
    if event.get('httpMethod') == 'OPTIONS':
        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({'message': 'OK'})
        }

    try:
        # Parse request body
        if isinstance(event.get('body'), str):
            body = json.loads(event['body'])
        else:
            body = event.get('body', {})

        pdf_data = body.get('pdfData', '')
        file_name = body.get('fileName', 'unknown.pdf')

        if not pdf_data:
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({
                    'error': 'Missing required field: pdfData',
                    'success': False
                })
            }

        logger.info(f"Extracting text from PDF: {file_name}")

        # Decode base64 PDF data
        pdf_bytes = base64.b64decode(pdf_data)
        logger.info(f"PDF size: {len(pdf_bytes)} bytes")

        # Extract text using PyPDF2
        pdf_file = BytesIO(pdf_bytes)
        pdf_reader = PdfReader(pdf_file)
        num_pages = len(pdf_reader.pages)

        logger.info(f"PDF has {num_pages} pages")

        # Extract text from all pages
        text_parts = []
        for page_num, page in enumerate(pdf_reader.pages):
            page_text = page.extract_text()
            if page_text:
                text_parts.append(page_text)
                logger.info(f"  Page {page_num + 1}/{num_pages}: Extracted {len(page_text)} characters")

        # Combine all pages
        full_text = '\n\n'.join(text_parts)

        logger.info(f"✅ Successfully extracted {len(full_text)} characters from {num_pages} pages")

        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({
                'text': full_text,
                'pages': num_pages,
                'fileName': file_name,
                'charactersExtracted': len(full_text),
                'extractionMethod': 'PyPDF2',
                'success': True
            })
        }

    except Exception as e:
        logger.error(f"❌ Error extracting PDF: {str(e)}")
        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'error': f"Failed to extract PDF text: {str(e)}",
                'success': False
            })
        }
