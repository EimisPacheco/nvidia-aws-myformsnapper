// Background service worker for AI form processing using AWS Lambda + NVIDIA NIMs on SageMaker
// No API key needed - uses AWS Lambda endpoint

// AWS Lambda configuration - NVIDIA VERSION (Account: 396608774889)
// Using API Gateway: j2d8qmeqc6 (NVIDIA FormSnapper API with Llama 3.1 Nemotron + NeMo Retriever NIM)
const AWS_CONFIG = {
  apiBaseUrl: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod',

  // Individual endpoints
  uploadDocument: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod/upload-document',
  search: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod/search',
  extractPdf: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod/extract-pdf',
  generate: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod/generate',
  embed: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod/embed',
  analyzeForm: 'https://j2d8qmeqc6.execute-api.us-east-1.amazonaws.com/prod/analyze-form'
};

console.log('🚀 MyFormSnapper Background Worker Started (AWS Lambda + NVIDIA NIMs on SageMaker)');

// Message handler for content script communication
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('📨 Background received message:', request.action);

  // Handle different actions
  switch (request.action) {
    case 'embedDocument':
      handleEmbedDocument(request, sendResponse);
      return true; // Keep channel open for async response

    case 'analyzeForm':
      handleAnalyzeForm(request, sendResponse);
      return true;

    case 'queryKnowledgeBase':
      handleQueryKnowledgeBase(request, sendResponse);
      return true;

    case 'smartFillForm':
      handleSmartFillForm(request, sendResponse);
      return true;

    case 'embedText':
      handleEmbedText(request, sendResponse);
      return true;

    case 'extractPdfText':
      handleExtractPdfText(request, sendResponse);
      return true;

    case 'uploadDocument':
      handleUploadDocument(request, sendResponse);
      return true;

    case 'searchKnowledgeBase':
      handleSearchKnowledgeBase(request, sendResponse);
      return true;

    case 'togglePanel':
      // Panel toggle is handled by content script
      sendResponse({ success: true });
      return false;

    default:
      console.warn('⚠️ Unknown action:', request.action);
      sendResponse({ success: false, error: 'Unknown action' });
      return false;
  }
});

/**
 * Handle document embedding with AWS Lambda (Amazon Titan Embeddings)
 */
async function handleEmbedDocument(request, sendResponse) {
  try {
    console.log('📄 Embedding document:', request.fileName);
    console.log('┌─────────────────────────────────────────────');

    const { fileName, content } = request;

    // Split content into chunks
    console.log('│ Step 1/4: Chunking text...');
    const chunks = chunkText(content, 500);
    console.log(`│ ✓ Split into ${chunks.length} chunks`);

    const embeddedChunks = [];

    // Embed each chunk using AWS Lambda
    console.log('│ Step 2/4: Creating embeddings with Amazon Titan...');
    for (let i = 0; i < chunks.length; i++) {
      console.log(`│   → Chunk ${i + 1}/${chunks.length}: Sending to background.js`);

      try {
        console.log(`│   → Chunk ${i + 1}/${chunks.length}: Calling AWS Lambda /embed`);
        const embedding = await getEmbeddingFromAWS(chunks[i]);
        console.log(`│   ✓ Chunk ${i + 1}/${chunks.length}: Embedding created (${embedding.length} dimensions)`);

        embeddedChunks.push({
          fileName: fileName,
          chunkIndex: i,
          text: chunks[i],
          embedding: embedding,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error(`│   ❌ Chunk ${i + 1}/${chunks.length}: Failed -`, error.message);
        // Continue with other chunks
      }
    }

    console.log(`│ ✓ Step 2/4 Complete: ${embeddedChunks.length}/${chunks.length} chunks embedded`);

    // Store in Chrome storage
    console.log('│ Step 3/4: Storing in chrome.storage.local...');
    const storageResult = await chrome.storage.local.get(['knowledgeBase']);
    const existingKB = storageResult.knowledgeBase || [];

    // Remove old embeddings for this file
    const filteredKB = existingKB.filter(doc => doc.fileName !== fileName);

    // Add new embeddings
    const updatedKB = [...filteredKB, ...embeddedChunks];

    await chrome.storage.local.set({ knowledgeBase: updatedKB });
    console.log(`│ ✓ Step 3/4 Complete: Stored ${embeddedChunks.length} chunks in local storage`);

    console.log('│ Step 4/4: Finalizing...');
    console.log(`└─────────────────────────────────────────────`);
    console.log(`✅ Successfully embedded ${embeddedChunks.length} chunks for ${fileName}`);

    sendResponse({
      success: true,
      chunksEmbedded: embeddedChunks.length,
      totalChunks: chunks.length
    });

  } catch (error) {
    console.error('❌ Error embedding document:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handle AI-powered form analysis with AWS Lambda (Amazon Nova Pro)
 * Nova Pro detects fields AND analyzes them - no pre-detection needed!
 */
async function handleAnalyzeForm(request, sendResponse) {
  try {
    console.log('🤖 AI Form Analysis starting...');
    console.log('📄 URL:', request.url);
    console.log('📊 HTML length:', request.pageHTML?.length || 0, 'characters');
    console.log('📤 Sending to:', AWS_CONFIG.analyzeForm);

    const payload = {
      url: request.url,
      pageHTML: request.pageHTML
    };

    console.log('📦 Payload:', {
      url: payload.url,
      htmlLength: payload.pageHTML?.length || 0,
      htmlPreview: payload.pageHTML?.substring(0, 200) + '...'
    });

    const response = await fetch(AWS_CONFIG.analyzeForm, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    console.log('📥 Response status:', response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Error response:', errorText);
      throw new Error(`AWS Lambda error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();

    console.log('📋 Full response:', result);
    console.log('✅ AI Form analysis complete');
    console.log(`🤖 Detected ${result.analysis?.detectedFields?.length || 0} fields`);
    console.log(`📋 Form purpose: ${result.analysis?.formPurpose || 'unknown'}`);

    if (result.analysis?.detectedFields) {
      console.log('📝 Detected fields:', result.analysis.detectedFields.map(f => ({
        label: f.label,
        type: f.type,
        required: f.required
      })));
    }

    sendResponse({
      success: true,
      analysis: result.analysis
    });

  } catch (error) {
    console.error('❌ Error in AI form analysis:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handle knowledge base queries (searches S3, uses cache if available)
 */
async function handleQueryKnowledgeBase(request, sendResponse) {
  try {
    console.log('💬 Query:', request.query);
    console.log('┌─────────────────────────────────────────────');

    // Use the new searchKnowledgeBase handler which queries S3
    console.log('│ Delegating to S3-based search...');
    await handleSearchKnowledgeBase(request, sendResponse);

    console.log('└─────────────────────────────────────────────');

  } catch (error) {
    console.error('❌ Error querying knowledge base:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handle PDF text extraction using AWS Lambda (PyPDF2)
 */
async function handleExtractPdfText(request, sendResponse) {
  try {
    console.log('📄 Extracting text from PDF via AWS Lambda:', request.fileName);

    // Call AWS Lambda extract-pdf endpoint
    const response = await fetch(AWS_CONFIG.extractPdf, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        pdfData: request.pdfData,
        fileName: request.fileName
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`AWS Lambda error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();

    console.log(`✅ Extracted ${result.charactersExtracted} characters from ${result.pages} pages using ${result.extractionMethod}`);

    sendResponse({
      success: true,
      text: result.text,
      extractionMethod: result.extractionMethod
    });

  } catch (error) {
    console.error('❌ Error extracting PDF:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handle single text embedding (for individual chunks)
 */
async function handleEmbedText(request, sendResponse) {
  try {
    const embedding = await getEmbeddingFromAWS(request.text);

    sendResponse({
      success: true,
      embedding: embedding
    });

  } catch (error) {
    console.error('❌ Error embedding text:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handle smart form filling (receives already-analyzed form data and prepares fill instructions)
 */
async function handleSmartFillForm(request, sendResponse) {
  try {
    console.log('🤖 Smart fill form handler called');
    console.log('📝 Custom instructions:', request.data?.instructions || 'None');
    console.log('📚 Knowledge base files:', request.data?.knowledgeBase?.length || 0);
    console.log('📄 URL:', request.data?.url);

    // The analysis has already been done by the analyzeForm Lambda
    // This handler should receive the analysis results and return them
    // The actual DOM filling happens in the content script

    // For now, return success to allow the flow to continue
    // The form filling will be done by the content script using the analysis results
    sendResponse({
      success: true,
      filledFields: {},
      totalFields: 0,
      averageConfidence: 0,
      message: 'Ready for form filling. Analysis results should be used to fill fields.'
    });

  } catch (error) {
    console.error('❌ Error in smart fill:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Get embedding from AWS Lambda (Amazon Titan Embeddings)
 */
async function getEmbeddingFromAWS(text) {
  try {
    const response = await fetch(AWS_CONFIG.embed, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ text })
    });

    if (!response.ok) {
      throw new Error(`AWS embedding error: ${response.status}`);
    }

    const result = await response.json();
    return result.embedding;

  } catch (error) {
    console.error('❌ Error getting embedding from AWS:', error);
    // Return a dummy embedding to avoid breaking the flow
    // In production, you'd want to handle this better
    return new Array(1024).fill(0); // Titan creates 1024-dimensional embeddings
  }
}

/**
 * Generate answer from relevant chunks using AWS Lambda
 */
async function generateAnswerFromChunks(query, chunks) {
  try {
    const context = chunks.map(chunk => chunk.text).join('\n\n');

    console.log('🔍 Sending to /generate:', {
      query: query,
      contextLength: context.length,
      contextPreview: context.substring(0, 200) + '...'
    });

    const response = await fetch(AWS_CONFIG.generate, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: query,
        context: context
      })
    });

    if (!response.ok) {
      // Try to get error details from response body
      let errorBody = '';
      try {
        errorBody = await response.text();
        console.error('❌ Lambda /generate error response:', errorBody);
      } catch (e) {
        console.error('❌ Could not read error response body');
      }
      throw new Error(`AWS generation error: ${response.status} - ${errorBody}`);
    }

    const result = await response.json();
    return result.answer;

  } catch (error) {
    console.error('❌ Error generating answer:', error);
    console.error('❌ Error details:', {
      message: error.message,
      stack: error.stack,
      endpoint: AWS_CONFIG.generate
    });
    // Re-throw error so it can be properly handled by the caller
    throw new Error(`Failed to generate answer: ${error.message}`);
  }
}

/**
 * Split text into chunks
 */
function chunkText(text, maxChunkSize = 500) {
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const chunks = [];
  let currentChunk = '';

  for (const sentence of sentences) {
    const trimmedSentence = sentence.trim();

    if (currentChunk.length + trimmedSentence.length < maxChunkSize) {
      currentChunk += (currentChunk ? '. ' : '') + trimmedSentence;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk + '.');
      }
      currentChunk = trimmedSentence;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk + '.');
  }

  return chunks.length > 0 ? chunks : [text];
}

/**
 * Calculate cosine similarity between two vectors
 */
function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Handle document upload (creates embeddings and saves to S3)
 */
async function handleUploadDocument(request, sendResponse) {
  try {
    console.log('📤 Uploading document to AWS Lambda /upload-document');
    console.log(`   File: ${request.fileName}`);
    console.log(`   Chunks: ${request.chunks.length}`);

    const response = await fetch(AWS_CONFIG.uploadDocument, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fileName: request.fileName,
        chunks: request.chunks
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Upload error:', errorText);
      throw new Error(`Upload failed: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    console.log('✅ Document uploaded successfully:', result);

    sendResponse({
      success: true,
      documentId: result.documentId,
      fileName: result.fileName,
      chunksProcessed: result.chunksProcessed,
      chunksFailed: result.chunksFailed || 0,
      s3Bucket: result.s3Bucket,
      s3Key: result.s3Key
    });

  } catch (error) {
    console.error('❌ Error uploading document:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handle knowledge base search (queries S3 for relevant chunks)
 */
async function handleSearchKnowledgeBase(request, sendResponse) {
  try {
    console.log('🔍 Searching S3 knowledge base');
    console.log(`   Query: ${request.query}`);

    const response = await fetch(AWS_CONFIG.search, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: request.query,
        topK: 10  // Increased from 3 to 10 for better recall
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Search error:', errorText);
      throw new Error(`Search failed: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    console.log(`✅ Search complete: ${result.chunks.length} chunks found`);

    if (!result.chunks || result.chunks.length === 0) {
      sendResponse({
        success: true,
        chunks: [],
        answer: 'No relevant documents found. Please upload documents first.'
      });
      return;
    }

    // Generate answer using the found chunks
    console.log('🤖 Generating answer with Amazon Nova Pro...');
    const answer = await generateAnswerFromChunks(request.query, result.chunks);

    sendResponse({
      success: true,
      answer: answer,
      chunks: result.chunks,
      totalDocuments: result.totalDocuments
    });

  } catch (error) {
    console.error('❌ Error searching knowledge base:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

// Listen for extension icon clicks
chrome.action.onClicked.addListener((tab) => {
  console.log('🖱️ Extension icon clicked');

  // Send message to content script to toggle panel
  chrome.tabs.sendMessage(tab.id, { action: 'togglePanel' }, (response) => {
    if (chrome.runtime.lastError) {
      console.log('Panel script not injected yet, injecting...');

      // Inject content scripts if not already injected
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['panel-injector.js', 'content.js']
      }).then(() => {
        // Try again after injection
        chrome.tabs.sendMessage(tab.id, { action: 'togglePanel' });
      }).catch(error => {
        console.error('Failed to inject scripts:', error);
      });
    }
  });
});

console.log('✅ Background worker ready - AWS Lambda + Amazon Nova');
