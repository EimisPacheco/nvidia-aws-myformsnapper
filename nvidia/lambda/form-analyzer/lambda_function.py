"""
MyFormSnapper - AI-Powered Form Analyzer Lambda Function (NVIDIA Version)

Uses NVIDIA Llama 3.1 on SageMaker to:
- DETECT form fields from raw HTML (AI does the detection!)
- Understand field purpose and context
- Search knowledge base for relevant values
- Return smart filling suggestions

FULLY AI-POWERED - No pre-detection needed!
"""

import json
import os
import boto3
import logging
import re
from typing import Dict, Any

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
sagemaker_runtime = boto3.client(
    'sagemaker-runtime',
    region_name=os.environ.get('AWS_REGION', 'us-east-1')
)
s3_client = boto3.client('s3', region_name='us-east-1')
lambda_client = boto3.client('lambda', region_name='us-east-1')

# Environment variables
S3_EMBEDDINGS_BUCKET = os.environ.get('S3_EMBEDDINGS_BUCKET')
LLAMA_ENDPOINT = os.environ.get('LLAMA_ENDPOINT', 'nvidia-formsnapper-llama31-endpoint')

def lambda_handler(event, context):
    """
    Main Lambda handler - AI detects AND analyzes forms

    Expected input:
    {
        "url": "https://example.com/form",
        "pageHTML": "<html>...</html>"
    }

    Returns:
    {
        "success": true,
        "analysis": {
            "formPurpose": "job_application",
            "confidence": 0.95,
            "detectedFields": [
                {
                    "selector": "input[name='email']",
                    "type": "email",
                    "label": "Email Address",
                    "suggestedValue": "user@example.com",
                    "confidence": 0.92
                }
            ],
            "reasoning": "This appears to be a job application..."
        }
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

        url = body.get('url', '')
        page_html = body.get('pageHTML', '')

        logger.info(f"AI Form Analysis starting (NVIDIA Llama 3.1)")
        logger.info(f"URL: {url}")
        logger.info(f"HTML length: {len(page_html)} characters")

        # Validate input
        if not url or not page_html:
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({
                    'success': False,
                    'error': 'Missing required fields: url and pageHTML'
                })
            }

        # Use AI to detect AND analyze forms
        analysis = ai_detect_and_analyze_form(url, page_html)

        logger.info(f"✅ Analysis complete")
        logger.info(f"Detected {len(analysis.get('detectedFields', []))} fields")
        logger.info(f"Form purpose: {analysis.get('formPurpose')}")

        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({
                'success': True,
                'analysis': analysis
            })
        }

    except Exception as e:
        logger.error(f"Error in AI form analysis: {str(e)}", exc_info=True)

        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'success': False,
                'error': str(e)
            })
        }


def ai_detect_and_analyze_form(url: str, page_html: str) -> Dict[str, Any]:
    """
    Use NVIDIA Llama 3.1 on SageMaker to DETECT form fields and ANALYZE them
    AI does everything - no pre-detection needed!
    """

    # Log HTML info for debugging
    logger.info(f"Received HTML length: {len(page_html)} characters")

    # For Google Forms, find where the actual form content starts
    # Google Forms has unique markers we can search for
    form_markers = ['role="textbox"', 'role="radiogroup"', 'name="entry.', 'aria-label']

    # Find the earliest form marker position
    earliest_form_pos = None
    for marker in form_markers:
        pos = page_html.find(marker)
        if pos != -1:
            logger.info(f"Found '{marker}' at position {pos}")
            if earliest_form_pos is None or pos < earliest_form_pos:
                earliest_form_pos = pos

    # Strategy: If form content appears late in the HTML (beyond 60KB),
    # extract a window of HTML that includes the form content
    # REDUCED for faster processing (API Gateway 29s timeout)
    max_html_length = 50000  # Reduced from 80K to 50K for speed

    if len(page_html) > max_html_length:
        logger.info(f"HTML too long ({len(page_html)} chars), need to truncate to {max_html_length}")

        if earliest_form_pos and earliest_form_pos > 60000:
            # Form content appears late - extract window around form content
            # Start 10KB before first form marker to get context
            start_pos = max(0, earliest_form_pos - 10000)
            end_pos = start_pos + max_html_length

            logger.info(f"Form content at position {earliest_form_pos} - extracting window from {start_pos} to {end_pos}")
            page_html = page_html[start_pos:end_pos]
            logger.info(f"Extracted {len(page_html)} chars centered on form content")
        else:
            # Form content is early or not found - use first 80KB
            logger.info(f"Using first {max_html_length} chars (form at position {earliest_form_pos})")
            page_html = page_html[:max_html_length]

    # Log sample of HTML being analyzed
    logger.info(f"First 500 chars of analyzed HTML: {page_html[:500]}")

    # Verify form markers are present in the HTML we're sending to Llama
    has_textbox = 'role="textbox"' in page_html
    has_entry = 'name="entry.' in page_html
    has_radiogroup = 'role="radiogroup"' in page_html
    logger.info(f"HTML contains role=textbox: {has_textbox}")
    logger.info(f"HTML contains name=entry: {has_entry}")
    logger.info(f"HTML contains role=radiogroup: {has_radiogroup}")

    # Create AI prompt for field detection ONLY (we'll search for values separately using semantic search)
    prompt = f"""You are an AI-powered form field detector. Analyze this webpage's HTML and detect ALL form fields.

URL: {url}

HTML CONTENT (truncated):
{page_html}

TASK:
1. DETECT all form input fields in the HTML including:
   - Traditional <input>, <textarea>, <select> elements with name="entry.*"
   - Google Forms text fields: elements with role="textbox" or aria-label
   - Google Forms radio buttons: look for role="radiogroup" or role="radio" groups
   - Google Forms checkboxes: look for role="checkbox" or role="group" with checkboxes
   - Google Forms dropdowns: role="listbox" or role="combobox"
   - ContentEditable elements with aria-label
   - Any elements with aria-label describing form input
   - Look for text near required "*" markers
   - For radio/checkbox groups, detect the QUESTION text and all available OPTIONS

IMPORTANT ARIA ATTRIBUTES TO CHECK:
   - aria-disabled="true" → SKIP this field (it's disabled)
   - aria-readonly="true" → SKIP this field (it's read-only)
   - aria-hidden="true" → SKIP this field (it's hidden from users)
   - aria-labelledby → Follow the ID reference to find the actual label text
   - aria-describedby → Additional context about the field
   - data-initial-value → Google Forms stores current value here
   - tabindex="-1" → Field cannot receive keyboard focus (might be decorative)
   - required attribute or aria-required="true" → Field is required

2. For EACH detected field, identify:
   - A unique CSS selector to find the element (or radio group)
   - The field type (email, text, tel, radio, checkbox, select, textarea, etc.)
   - The field label (check aria-label, aria-labelledby, placeholder, or nearby <label>)
   - Whether it appears required (required attribute, aria-required="true", or "*" marker)
   - Whether it's disabled or readonly (aria-disabled, aria-readonly, disabled, readonly)
   - The field's purpose (what information it's asking for)
   - For radio/checkbox: include available options in the label

SKIP FIELDS THAT ARE:
   - Disabled (aria-disabled="true" or disabled attribute)
   - Read-only (aria-readonly="true" or readonly attribute)
   - Hidden (aria-hidden="true" or display:none or visibility:hidden)
   - Decorative (tabindex="-1" and no aria-label)

3. UNDERSTAND the form's purpose (job application, contact form, survey, etc.)

Return ONLY valid JSON with this EXACT structure:
{{
  "formPurpose": "job_application|contact_form|survey|registration|other",
  "confidence": 0.0-1.0,
  "reasoning": "brief explanation of the form's purpose",
  "detectedFields": [
    {{
      "selector": "css selector like input[name='email'] or div[role='radiogroup']",
      "type": "email|text|tel|url|date|radio|checkbox|select|textarea",
      "label": "visible label or aria-label (for radio: include question)",
      "purpose": "what this field is asking for (e.g., 'work_email', 'full_name', 'phone_number')",
      "required": true|false,
      "disabled": true|false,
      "readonly": true|false,
      "options": ["option1", "option2"]
    }}
  ]
}}

NOTES:
- For radio/checkbox fields, include "options" array with all available choices
- For text fields, options array can be omitted or empty
- DO NOT include suggestedValue or confidence per field - we'll search the knowledge base separately using semantic search

IMPORTANT RULES:
1. Return ONLY the JSON object, no explanation before or after
2. Include ALL form fields you can detect in the HTML
3. Use specific CSS selectors that uniquely identify each field

Analyze the HTML now and return the JSON:"""

    try:
        logger.info("Calling NVIDIA Llama 3.1 on SageMaker for AI field detection...")

        # Call NVIDIA Llama 3.1 via SageMaker
        response = sagemaker_runtime.invoke_endpoint(
            EndpointName=LLAMA_ENDPOINT,
            ContentType='application/json',
            Body=json.dumps({
                "inputs": prompt,
                "parameters": {
                    "max_new_tokens": 8000,
                    "temperature": 0.1,
                    "top_p": 0.9,
                    "do_sample": True
                }
            })
        )

        # Parse response from Hugging Face TGI format
        response_body = json.loads(response['Body'].read().decode('utf-8'))

        # TGI returns a list with one item containing "generated_text"
        if isinstance(response_body, list) and len(response_body) > 0:
            ai_text = response_body[0].get('generated_text', '')
        else:
            ai_text = response_body.get('generated_text', '')

        logger.info(f"Llama 3.1 response length: {len(ai_text)} chars")
        logger.info(f"Response preview: {ai_text[:200]}")

        # Extract JSON from response
        analysis = extract_json_from_response(ai_text)

        # Use optimized semantic search (get all chunks once, then extract values)
        # This is much faster than individual searches per field (1 search vs 13 searches)
        analysis = enhance_with_knowledge_base(analysis)

        return analysis

    except Exception as e:
        logger.error(f"Error calling Llama 3.1: {str(e)}")

        # Fallback: Return empty analysis
        return {
            "formPurpose": "unknown",
            "confidence": 0.0,
            "reasoning": f"AI detection failed: {str(e)}",
            "detectedFields": []
        }


def enhance_with_knowledge_base(analysis: Dict) -> Dict:
    """
    For fields with empty suggestedValue, search S3 knowledge base
    OPTIMIZED: Get all chunks once and reuse for all fields (faster than 13 individual searches)
    """
    logger.info("Searching knowledge base for field values using semantic search...")

    # Get ALL chunks once with a comprehensive query
    # This is much faster than 13 individual searches (1 search vs 13)
    all_chunks = get_all_knowledge_base_chunks()

    if not all_chunks:
        logger.warning("No chunks found in knowledge base")
        return analysis

    logger.info(f"Retrieved {len(all_chunks)} chunks from knowledge base")

    fields = analysis.get('detectedFields', [])
    filled_count = 0

    for field in fields:
        # If AI already suggested a value, skip
        if field.get('suggestedValue'):
            continue

        # Use the pre-loaded chunks to extract value for this field
        purpose = field.get('purpose', '')
        label = field.get('label', '')

        if purpose or label:
            # Extract value from chunks using AI
            extracted_value = extract_value_from_chunks(label, purpose, all_chunks)

            if extracted_value:
                field['suggestedValue'] = extracted_value
                filled_count += 1

    logger.info(f"Filled {filled_count} fields with values from knowledge base")
    return analysis


def get_all_knowledge_base_chunks() -> list:
    """
    Get all chunks from knowledge base with a comprehensive query
    This is faster than making individual searches for each field
    """
    try:
        # Use a comprehensive query that will match most resume content
        query = "full resume profile contact information work experience education skills background"

        search_payload = {
            "body": json.dumps({
                "query": query,
                "topK": 14  # Get top 14 chunks - covers entire resume
            })
        }

        search_response = lambda_client.invoke(
            FunctionName='nvidia-formsnapper-search-embeddings',
            InvocationType='RequestResponse',
            Payload=json.dumps(search_payload)
        )

        search_result = json.loads(search_response['Payload'].read().decode('utf-8'))

        if search_result.get('statusCode') != 200:
            logger.warning(f"Search failed: {search_result}")
            return []

        body = json.loads(search_result.get('body', '{}'))
        chunks = body.get('chunks', [])

        return chunks

    except Exception as e:
        logger.error(f"Error getting knowledge base chunks: {str(e)}")
        return []


def extract_value_from_chunks(field_label: str, field_purpose: str, chunks: list) -> str:
    """
    Extract value for a specific field from pre-loaded chunks
    Uses NVIDIA Llama 3.1 to extract the relevant information
    """
    try:
        if not chunks:
            return ""

        # Combine chunks into context
        context = "\n\n".join([chunk.get('text', '') for chunk in chunks])

        # Use AI to extract the specific value
        prompt = f"""Extract the {field_label} from the following resume/document text.

Field to extract: {field_label}
Purpose: {field_purpose}

Document text:
{context[:8000]}

Instructions:
- Return ONLY the exact value requested (e.g., just "John" for first name, just "john@example.com" for email)
- If the information is not found, return "NOT_FOUND"
- Do not add any explanation or extra text

Value:"""

        response = sagemaker_runtime.invoke_endpoint(
            EndpointName=LLAMA_ENDPOINT,
            ContentType='application/json',
            Body=json.dumps({
                "inputs": prompt,
                "parameters": {
                    "max_new_tokens": 200,
                    "temperature": 0.1,
                    "do_sample": True
                }
            })
        )

        result = json.loads(response['Body'].read().decode('utf-8'))

        # Parse TGI response format
        if isinstance(result, list) and len(result) > 0:
            extracted_value = result[0].get('generated_text', '').strip()
        else:
            extracted_value = result.get('generated_text', '').strip()

        if extracted_value == "NOT_FOUND" or not extracted_value:
            return ""

        logger.info(f"Extracted value for '{field_label}': {extracted_value[:50]}")
        return extracted_value

    except Exception as e:
        logger.error(f"Error extracting value for {field_label}: {str(e)}")
        return ""


def extract_json_from_response(text: str) -> Dict:
    """Extract JSON object from AI response"""

    # Try to find JSON in the response
    json_match = re.search(r'\{.*\}', text, re.DOTALL)

    if json_match:
        try:
            json_str = json_match.group()
            logger.info(f"Extracted JSON length: {len(json_str)} chars")
            return json.loads(json_str)
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse JSON: {e}")
            logger.error(f"JSON string: {json_str[:500]}")

    # Return empty structure if parsing fails
    logger.warning("Could not extract valid JSON from Llama 3.1 response")
    return {
        "formPurpose": "unknown",
        "confidence": 0.0,
        "reasoning": "Could not parse AI response",
        "detectedFields": []
    }
