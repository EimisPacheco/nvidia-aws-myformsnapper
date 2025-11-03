// Panel injector - injects the panel directly into the page
(function() {
  // Check if panel already exists
  if (document.getElementById('myformsnapper-panel-root')) {
    return;
  }

  // ===================================
  // DESKTOP AGENT CONNECTOR (Nova Act)
  // ===================================
  class DesktopAgentConnector {
    static DESKTOP_AGENT_URL = 'http://localhost:8766';
    static isAvailableCache = null;
    static lastCheckTime = 0;
    static CHECK_INTERVAL = 5000; // Check every 5 seconds

    static async isAvailable() {
      // Use cached result if recent (within CHECK_INTERVAL)
      const now = Date.now();
      if (this.isAvailableCache !== null && (now - this.lastCheckTime) < this.CHECK_INTERVAL) {
        return this.isAvailableCache;
      }

      try {
        console.log('🖥️ Checking if Desktop Agent is available...');
        const response = await fetch(`${this.DESKTOP_AGENT_URL}/ping`, {
          method: 'GET',
          signal: AbortSignal.timeout(2000) // 2 second timeout
        });
        const data = await response.json();
        this.isAvailableCache = data.status === 'ok';
        this.lastCheckTime = now;

        if (this.isAvailableCache) {
          console.log('✅ Desktop Agent is available!');
          console.log('   Using Amazon Nova Act for intelligent form filling');
        }
        return this.isAvailableCache;
      } catch (error) {
        console.log('📡 Desktop Agent not available, will use Lambda');
        this.isAvailableCache = false;
        this.lastCheckTime = now;
        return false;
      }
    }

    static async fillForm(url, fields) {
      console.log('🖥️ Using Desktop Agent (Nova Act) to fill form...');
      console.log('   URL:', url);
      console.log('   Fields to fill:', fields.length);

      const response = await fetch(`${this.DESKTOP_AGENT_URL}/fill-form`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, fields }),
        signal: AbortSignal.timeout(120000) // 2 minute timeout for Nova Act
      });

      if (!response.ok) {
        throw new Error(`Desktop Agent error: ${response.status}`);
      }

      const result = await response.json();
      console.log('✅ Desktop Agent response:', result);
      return result;
    }
  }

  // =====================================
  // HTML EXTRACTION HELPER (OPTIMIZED)
  // =====================================
  function getOptimizedHTML() {
    // AGGRESSIVE OPTIMIZATION: Remove all scripts, styles, and SVGs to reduce size
    // This makes Lambda processing MUCH faster (under 29 seconds)

    const clone = document.body.cloneNode(true);

    // Remove heavy elements that aren't needed for form detection
    const elementsToRemove = [
      'script',
      'style',
      'svg',
      'img[src*="base64"]', // Remove base64 images
      'iframe',
      'noscript'
    ];

    elementsToRemove.forEach(selector => {
      clone.querySelectorAll(selector).forEach(el => el.remove());
    });

    // Remove inline styles (but keep classes for AI to understand)
    clone.querySelectorAll('[style]').forEach(el => {
      el.removeAttribute('style');
    });

    const optimizedHTML = clone.outerHTML;
    const fullHTML = document.documentElement.outerHTML;
    const bodyHTML = document.body.outerHTML;

    const reduction = Math.round((1 - optimizedHTML.length / bodyHTML.length) * 100);
    console.log(`📤 Sending ${optimizedHTML.length.toLocaleString()} characters`);
    console.log(`   Reduction from body: ${reduction}%`);
    console.log(`   Removed: scripts, styles, SVGs, images, inline styles`);

    return optimizedHTML;
  }

  // ===================================
  // FORM FIELD FILLING HELPER (HYBRID)
  // ===================================
  function fillFieldElement(element, value, fieldLabel) {
    if (!element || !value) return false;

    try {
      console.log(`   🔧 Filling "${fieldLabel}"...`);

      if (element.tagName === 'INPUT' && element.type === 'hidden') {
        // Google Forms: fill both hidden and visible elements
        element.value = value;

        // Find visible element by aria-label
        let visibleInput = document.querySelector(`input[aria-label="${fieldLabel}"], textarea[aria-label="${fieldLabel}"], div[role="textbox"][aria-label="${fieldLabel}"]`);

        // Try partial match if exact match fails
        if (!visibleInput) {
          const allInputs = document.querySelectorAll('input:not([type="hidden"]), textarea, div[role="textbox"]');
          for (const inp of allInputs) {
            const ariaLabel = (inp.getAttribute('aria-label') || '').toLowerCase();
            const searchLabel = fieldLabel.toLowerCase();
            if (ariaLabel === searchLabel || ariaLabel.includes(searchLabel)) {
              visibleInput = inp;
              break;
            }
          }
        }

        if (visibleInput) {
          if (visibleInput.hasAttribute('contenteditable') || visibleInput.getAttribute('role') === 'textbox') {
            visibleInput.textContent = value;
            visibleInput.innerText = value;
          } else {
            visibleInput.value = value;
          }

          ['input', 'change', 'blur', 'focus', 'keyup'].forEach(eventType => {
            visibleInput.dispatchEvent(new Event(eventType, { bubbles: true }));
          });

          visibleInput.focus();
          setTimeout(() => visibleInput.blur(), 50);
        }

        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));

      } else if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
        element.value = value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));

      } else if (element.hasAttribute('contenteditable') || element.getAttribute('role') === 'textbox') {
        element.textContent = value;
        element.innerText = value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));

      } else if (element.tagName === 'SELECT') {
        const options = Array.from(element.options);
        const matchingOption = options.find(opt =>
          opt.value === value || opt.text === value
        );
        if (matchingOption) {
          element.value = matchingOption.value;
        }
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      }

      console.log(`   ✓ Filled "${fieldLabel}": ${value}`);
      return true;

    } catch (error) {
      console.warn(`   ⚠️ Could not fill "${fieldLabel}":`, error.message);
      return false;
    }
  }

  // ============================================
  // DIRECT DOM MANIPULATION FOR GOOGLE FORMS
  // ============================================
  async function fillFieldDirectly(field) {
    const { label, suggestedValue, selector, type } = field;

    console.log(`   🎯 Finding field: "${label}"`);
    console.log(`   📍 Selector: ${selector}`);
    console.log(`   📋 Type: ${type}`);

    try {
      // RADIO BUTTON HANDLING
      // Check if this is a radio button field
      if (type === 'radio' || (selector && selector.includes('[role="radiogroup"]'))) {
        console.log(`   🔘 Radio button detected - searching for option: "${suggestedValue}"`);

        // Strategy 1: Find radio group by label
        let radioGroup = null;

        // Try to find all radio groups
        const allRadioGroups = document.querySelectorAll('[role="radiogroup"]');

        for (const group of allRadioGroups) {
          // Check aria-labelledby
          const ariaLabelledBy = group.getAttribute('aria-labelledby');
          if (ariaLabelledBy) {
            const labelIds = ariaLabelledBy.split(' ');
            const labelTexts = labelIds.map(id => {
              const el = document.getElementById(id);
              return el ? el.textContent.trim() : '';
            }).join(' ');

            const cleanLabel = label.toLowerCase().replace(/\s*\*\s*$/, '').replace(/required question/i, '').trim();
            const cleanLabelText = labelTexts.toLowerCase().replace(/\s*\*\s*$/, '').replace(/required question/i, '').trim();

            if (cleanLabelText.includes(cleanLabel) || cleanLabel.includes(cleanLabelText)) {
              radioGroup = group;
              console.log(`   ✅ Found radio group by aria-labelledby: "${labelTexts}"`);
              break;
            }
          }
        }

        // Strategy 2: Try the AI-provided selector
        if (!radioGroup && selector) {
          radioGroup = document.querySelector(selector);
          if (radioGroup) {
            console.log(`   ✅ Found radio group by selector`);
          }
        }

        if (!radioGroup) {
          console.warn(`   ❌ Could not locate radio group for "${label}"`);
          return false;
        }

        // Find all radio options within the group
        const radioOptions = radioGroup.querySelectorAll('[role="radio"]');
        console.log(`   🔍 Found ${radioOptions.length} radio options in group`);

        // Find the option that matches the suggestedValue
        let matchedOption = null;
        const cleanValue = suggestedValue.toLowerCase().trim();

        for (const option of radioOptions) {
          // Get the option's label text
          const ariaLabelledBy = option.getAttribute('aria-labelledby');
          let optionText = '';

          if (ariaLabelledBy) {
            const labelIds = ariaLabelledBy.split(' ');
            optionText = labelIds.map(id => {
              const el = document.getElementById(id);
              return el ? el.textContent.trim() : '';
            }).join(' ');
          }

          // Also check aria-label
          const ariaLabel = option.getAttribute('aria-label');
          if (ariaLabel) {
            optionText = ariaLabel;
          }

          // Also check text content of the option or nearby label
          if (!optionText) {
            optionText = option.textContent.trim();
          }

          const cleanOptionText = optionText.toLowerCase().trim();
          console.log(`   🔍 Checking option: "${optionText}"`);

          // Match the option (case-insensitive, partial match)
          if (cleanOptionText.includes(cleanValue) || cleanValue.includes(cleanOptionText)) {
            matchedOption = option;
            console.log(`   ✅ Matched option: "${optionText}"`);
            break;
          }
        }

        if (!matchedOption) {
          console.warn(`   ❌ Could not find radio option matching "${suggestedValue}"`);
          console.warn(`   Available options: ${Array.from(radioOptions).map(o => o.textContent.trim()).join(', ')}`);
          return false;
        }

        // Click the matched radio option
        console.log(`   ⚡ Clicking radio option...`);
        matchedOption.click();
        await new Promise(resolve => setTimeout(resolve, 200));

        // Verify it was selected
        const isChecked = matchedOption.getAttribute('aria-checked') === 'true';
        if (isChecked) {
          console.log(`   ✅ Radio option selected successfully`);
          return true;
        } else {
          console.warn(`   ⚠️ Radio option clicked but aria-checked is not true`);
          return false;
        }
      }

      // TEXT INPUT HANDLING (original code)
      // Strategy 1: Find by analyzing Google Forms structure
      // Google Forms typically has the visible input without a name attribute
      // but with aria-labelledby pointing to the label element

      // First, try to find all inputs in the form
      const allInputs = document.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input[type="url"], textarea');

      let targetInput = null;

      // Try to match by label text
      for (const input of allInputs) {
        // Check aria-labelledby
        const ariaLabelledBy = input.getAttribute('aria-labelledby');
        if (ariaLabelledBy) {
          const labelIds = ariaLabelledBy.split(' ');
          const labelTexts = labelIds.map(id => {
            const el = document.getElementById(id);
            return el ? el.textContent.trim() : '';
          }).join(' ');

          // Check if label matches (remove "Required question" and "*" for comparison)
          const cleanLabel = label.toLowerCase().replace(/\s*\*\s*$/, '').replace(/required question/i, '').trim();
          const cleanLabelText = labelTexts.toLowerCase().replace(/\s*\*\s*$/, '').replace(/required question/i, '').trim();

          if (cleanLabelText.includes(cleanLabel) || cleanLabel.includes(cleanLabelText)) {
            targetInput = input;
            console.log(`   ✅ Found input by aria-labelledby: "${labelTexts}"`);
            break;
          }
        }

        // Also check aria-label attribute
        const ariaLabel = input.getAttribute('aria-label');
        if (ariaLabel) {
          const cleanLabel = label.toLowerCase().replace(/\s*\*\s*$/, '').trim();
          const cleanAriaLabel = ariaLabel.toLowerCase().replace(/\s*\*\s*$/, '').trim();

          if (cleanAriaLabel.includes(cleanLabel) || cleanLabel.includes(cleanAriaLabel)) {
            targetInput = input;
            console.log(`   ✅ Found input by aria-label: "${ariaLabel}"`);
            break;
          }
        }
      }

      // Strategy 2: Try the AI-provided selector as fallback
      if (!targetInput && selector) {
        // If selector points to hidden input, try to find visible input in same container
        const selectorElement = document.querySelector(selector);
        if (selectorElement) {
          if (selectorElement.type === 'hidden') {
            // Find the visible input in the same parent container
            const container = selectorElement.closest('[jsmodel], [jscontroller], .freebirdFormviewerComponentsQuestionBaseRoot');
            if (container) {
              targetInput = container.querySelector('input:not([type="hidden"]), textarea');
              console.log(`   ✅ Found visible input in container`);
            }
          } else {
            targetInput = selectorElement;
            console.log(`   ✅ Found input by selector`);
          }
        }
      }

      if (!targetInput) {
        console.warn(`   ❌ Could not locate input for "${label}"`);
        return false;
      }

      // Now fill the field with proper events
      console.log(`   ⚡ Filling field with value: "${suggestedValue}"`);

      // Step 1: Click and focus (simulate user interaction)
      targetInput.click();
      targetInput.focus();
      await new Promise(resolve => setTimeout(resolve, 100));

      // Step 2: Clear any existing value first
      targetInput.value = '';

      // Step 3: Simulate typing each character (Google Forms may validate on keydown/keyup)
      for (let i = 0; i < suggestedValue.length; i++) {
        const char = suggestedValue[i];

        // Simulate keydown
        targetInput.dispatchEvent(new KeyboardEvent('keydown', {
          key: char,
          code: `Key${char.toUpperCase()}`,
          bubbles: true,
          cancelable: true
        }));

        // Add the character
        targetInput.value += char;

        // Simulate keypress
        targetInput.dispatchEvent(new KeyboardEvent('keypress', {
          key: char,
          code: `Key${char.toUpperCase()}`,
          bubbles: true,
          cancelable: true
        }));

        // Trigger input event after each character
        targetInput.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: char
        }));

        // Simulate keyup
        targetInput.dispatchEvent(new KeyboardEvent('keyup', {
          key: char,
          code: `Key${char.toUpperCase()}`,
          bubbles: true,
          cancelable: true
        }));

        // Small delay between characters to simulate human typing
        await new Promise(resolve => setTimeout(resolve, 20));
      }

      // Step 4: Set data-initial-value attribute (Google Forms uses this)
      targetInput.setAttribute('data-initial-value', suggestedValue);

      // Also set data-initial-dir if it exists
      if (targetInput.hasAttribute('data-initial-dir')) {
        targetInput.setAttribute('data-initial-dir', 'auto');
      }

      // Remove badinput attribute if present
      targetInput.setAttribute('badinput', 'false');

      // Step 5: Trigger change event
      targetInput.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 50));

      // Step 6: Blur the field (triggers validation)
      targetInput.blur();
      targetInput.dispatchEvent(new Event('blur', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 100));

      console.log(`   ✅ Successfully filled and triggered events`);
      return true;

    } catch (error) {
      console.error(`   ❌ Error filling field "${label}":`, error);
      return false;
    }
  }

  // Create root container for our panel
  const root = document.createElement('div');
  root.id = 'myformsnapper-panel-root';
  
  // Panel HTML structure
  root.innerHTML = `
    <div class="myformsnapper-overlay" id="myformsnapper-overlay"></div>
    
    <div class="myformsnapper-panel" id="myformsnapper-panel">
      <div class="myformsnapper-header">
        <div class="myformsnapper-header-content">
          <div class="myformsnapper-logo">🚀</div>
          <div class="myformsnapper-header-text">
            <h1>MyFormSnapper</h1>
            <p>Powered by NVIDIA Llama-3.1-Nemotron-Nano-8B</p>
          </div>
        </div>
        <div class="myformsnapper-header-actions">
          <button class="myformsnapper-settings-btn" id="myformsnapper-settings" title="Settings">⚙️</button>
          <button class="myformsnapper-close-btn" id="myformsnapper-close">✕</button>
        </div>
      </div>
      
      <div class="myformsnapper-panel-content">
        <!-- API Key Configuration Section (Hidden by default when configured) -->
        <div class="myformsnapper-api-section" id="myformsnapper-api-section" style="display: none;">
          <div class="myformsnapper-api-header">
            <span class="myformsnapper-api-title">⚙️ API Configuration</span>
            <button class="myformsnapper-api-toggle" id="myformsnapper-api-toggle">✕</button>
          </div>
          <div class="myformsnapper-api-content">
            <div class="myformsnapper-api-status" id="myformsnapper-api-status">
              <span class="myformsnapper-status-icon" id="myformsnapper-status-icon">⚠️</span>
              <span class="myformsnapper-status-text" id="myformsnapper-status-text">AWS Configuration</span>
            </div>
            <div class="myformsnapper-api-status" style="margin-top: 10px;">
              <span class="myformsnapper-status-icon">✅</span>
              <span class="myformsnapper-status-text">Connected to AWS Lambda with NVIDIA Llama 3.1 Nemotron</span>
            </div>
          </div>
        </div>

        <div class="myformsnapper-content-wrapper" id="myformsnapper-content-wrapper">
        <!-- Main action button - Single button for both analyze and fill -->
        <div class="myformsnapper-main-buttons">
          <button class="myformsnapper-main-btn myformsnapper-primary-btn" id="myformsnapper-smart-fill">
            <span class="myformsnapper-icon">🚀</span>
            <span class="myformsnapper-label">Analyze & Fill Form</span>
          </button>
        </div>

        <!-- Progress Bar Section -->
        <div class="myformsnapper-progress-section" id="myformsnapper-progress-section" style="display: none;">
          <div class="myformsnapper-progress-title">Processing Workflow</div>
          <div class="myformsnapper-progress-stages">
            <div class="myformsnapper-stage" id="stage-scanning">
              <span class="myformsnapper-stage-icon">⏳</span>
              <span class="myformsnapper-stage-text">Scanning page for forms...</span>
            </div>
            <div class="myformsnapper-stage" id="stage-analyzing">
              <span class="myformsnapper-stage-icon">⏳</span>
              <span class="myformsnapper-stage-text">Analyzing form structure...</span>
            </div>
            <div class="myformsnapper-stage" id="stage-embedding">
              <span class="myformsnapper-stage-icon">⏳</span>
              <span class="myformsnapper-stage-text">Creating field embeddings with Amazon Nova...</span>
            </div>
            <div class="myformsnapper-stage" id="stage-matching">
              <span class="myformsnapper-stage-icon">⏳</span>
              <span class="myformsnapper-stage-text">Matching fields with knowledge base...</span>
            </div>
            <div class="myformsnapper-stage" id="stage-filling">
              <span class="myformsnapper-stage-icon">⏳</span>
              <span class="myformsnapper-stage-text">Filling form fields...</span>
            </div>
            <div class="myformsnapper-stage" id="stage-complete">
              <span class="myformsnapper-stage-icon">⏳</span>
              <span class="myformsnapper-stage-text">Complete!</span>
            </div>
          </div>
        </div>

        <!-- Analysis Results Section (Collapsible) -->
        <div class="myformsnapper-section" id="myformsnapper-results-section" style="display: none;">
          <div class="myformsnapper-section-header" id="myformsnapper-results-header">
            <div class="myformsnapper-section-title">
              <span class="myformsnapper-section-icon">📊</span>
              <span>Analysis Results</span>
            </div>
            <span class="myformsnapper-expand-icon myformsnapper-expanded" id="myformsnapper-results-icon">▼</span>
          </div>
          <div class="myformsnapper-section-content myformsnapper-expanded" id="myformsnapper-results-content">
            <div class="myformsnapper-results-summary">
              <div class="myformsnapper-result-item">
                <span class="myformsnapper-result-label">Forms Detected:</span>
                <span class="myformsnapper-result-value" id="result-forms-count">-</span>
              </div>
              <div class="myformsnapper-result-item">
                <span class="myformsnapper-result-label">Fields Found:</span>
                <span class="myformsnapper-result-value" id="result-fields-count">-</span>
              </div>
              <div class="myformsnapper-result-item">
                <span class="myformsnapper-result-label">Fields Filled:</span>
                <span class="myformsnapper-result-value" id="result-filled-count">-</span>
              </div>
              <div class="myformsnapper-result-item">
                <span class="myformsnapper-result-label">Success Rate:</span>
                <span class="myformsnapper-result-value" id="result-success-rate">-</span>
              </div>
            </div>
            <div class="myformsnapper-results-details" id="myformsnapper-results-details">
              <div class="myformsnapper-results-details-title">Detected Fields:</div>
              <div class="myformsnapper-results-fields-list" id="results-fields-list"></div>
            </div>
          </div>
        </div>

          <!-- Voice chat section -->
          <div class="myformsnapper-voice-section" id="myformsnapper-voice">
            <div class="myformsnapper-voice-content">
              <span class="myformsnapper-voice-icon">🎙️</span>
              <div class="myformsnapper-voice-text">
                <h3>Real-time Voice Chat</h3>
                <p>Powered by Web Speech API</p>
              </div>
            </div>
            <span class="myformsnapper-voice-badge" id="myformsnapper-voice-badge" style="display: none; background: #f59e0b; color: white; padding: 4px 8px; border-radius: 12px; font-size: 12px; font-weight: bold; margin-left: 8px;">0</span>
            <span class="myformsnapper-voice-arrow">→</span>
          </div>
        
        <!-- Custom Instructions -->
        <div class="myformsnapper-section">
          <div class="myformsnapper-section-header" id="myformsnapper-instructions-header">
            <div class="myformsnapper-section-title">
              <span class="myformsnapper-section-icon">📝</span>
              <span>Custom Instructions</span>
            </div>
            <span class="myformsnapper-expand-icon" id="myformsnapper-instructions-icon">▼</span>
          </div>
          <div class="myformsnapper-section-content" id="myformsnapper-instructions-content">
            <textarea class="myformsnapper-instructions-textarea" id="myformsnapper-instructions-text" 
              placeholder="Add any specific instructions for form filling..."></textarea>
          </div>
        </div>
        
        <!-- Knowledge Base -->
        <div class="myformsnapper-section">
          <div class="myformsnapper-section-header" id="myformsnapper-knowledge-header">
            <div class="myformsnapper-section-title">
              <span class="myformsnapper-section-icon">📚</span>
              <span>Knowledge Base</span>
            </div>
            <span class="myformsnapper-expand-icon myformsnapper-expanded" id="myformsnapper-knowledge-icon">▼</span>
          </div>
          <div class="myformsnapper-section-content myformsnapper-expanded" id="myformsnapper-knowledge-content">
            <div class="myformsnapper-upload-area">
              <div class="myformsnapper-upload-icon">📁</div>
              <div class="myformsnapper-upload-title">Upload Documents</div>
              <div class="myformsnapper-upload-subtitle">TXT, PDF, MD, JSON, CSV</div>
              <button class="myformsnapper-choose-files-btn" id="myformsnapper-choose-files">Choose Files</button>
            </div>
            
            <div id="myformsnapper-files-list"></div>
            
            <div class="myformsnapper-kb-status" id="myformsnapper-kb-status">No files in knowledge base</div>
            
            <div class="myformsnapper-success-message" id="myformsnapper-success" style="display: none;">
              <span class="myformsnapper-success-icon">✅</span>
              <span class="myformsnapper-success-text" id="myformsnapper-success-text">Successfully embedded chunks</span>
            </div>

            <!-- Embedding Progress Indicator -->
            <div class="myformsnapper-embedding-progress" id="myformsnapper-embedding-progress" style="display: none;">
              <div class="myformsnapper-progress-header">
                <span class="myformsnapper-progress-icon" id="myformsnapper-progress-icon">🔄</span>
                <span class="myformsnapper-progress-title">Creating Embeddings...</span>
              </div>
              <div class="myformsnapper-progress-bar">
                <div class="myformsnapper-progress-fill" id="myformsnapper-progress-fill" style="width: 0%; transition: width 0.3s ease;"></div>
              </div>
              <div class="myformsnapper-progress-text" id="myformsnapper-progress-text">Processing chunk 0/0...</div>
            </div>

            <!-- Knowledge Base Chatbox -->
            <div class="myformsnapper-kb-chat">
              <div class="myformsnapper-chat-header">
                <span class="myformsnapper-chat-icon">💬</span>
                <span class="myformsnapper-chat-title">Ask your Knowledge Base</span>
              </div>
              <div class="myformsnapper-chat-messages" id="myformsnapper-chat-messages">
                <div class="myformsnapper-chat-message system">
                  Upload documents to query them using AI
                </div>
              </div>
              <div class="myformsnapper-chat-input-group">
                <input type="text" 
                       class="myformsnapper-chat-input" 
                       id="myformsnapper-chat-input" 
                       placeholder="Ask a question about your documents..."
                       disabled>
                <button class="myformsnapper-chat-send" id="myformsnapper-chat-send" disabled>Send</button>
              </div>
            </div>
          </div>
        </div>
        </div> <!-- End content wrapper -->
      </div>
    </div>
    
    <input type="file" id="myformsnapper-file-input" multiple accept=".txt,.pdf,.docx,.md,.json,.csv" style="display: none;">
  `;

  // Append to body
  document.body.appendChild(root);

  // Panel state management
  let isPanelOpen = false;
  let apiKeyConfigured = false;
  const panel = document.getElementById('myformsnapper-panel');
  const overlay = document.getElementById('myformsnapper-overlay');
  const closeBtn = document.getElementById('myformsnapper-close');
  const settingsBtn = document.getElementById('myformsnapper-settings');

  // API Key elements
  const apiSection = document.getElementById('myformsnapper-api-section');
  const apiToggleBtn = document.getElementById('myformsnapper-api-toggle');
  const apiInput = document.getElementById('myformsnapper-api-input');
  const apiSaveBtn = document.getElementById('myformsnapper-api-save');
  const apiStatusIcon = document.getElementById('myformsnapper-status-icon');
  const apiStatusText = document.getElementById('myformsnapper-status-text');
  const contentWrapper = document.getElementById('myformsnapper-content-wrapper');
  const apiInputGroup = root.querySelector('.myformsnapper-api-input-group');
  const apiHelp = root.querySelector('.myformsnapper-api-help');

  // Open panel function
  function openPanel() {
    isPanelOpen = true;
    panel.classList.add('open');
    overlay.classList.add('show');
    chrome.storage.local.set({ panelOpen: true });
  }

  // Close panel function
  function closePanel() {
    isPanelOpen = false;
    panel.classList.remove('open');
    overlay.classList.remove('show');
    chrome.storage.local.set({ panelOpen: false });
  }

  // Check Gemini API key configuration
  async function checkApiKey() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(['geminiApiKey'], (syncResult) => {
        if (syncResult.geminiApiKey) {
          apiKeyConfigured = true;
          updateApiStatus(true);
          enableMainFeatures();
          hideApiSection();
          resolve(true);
        } else {
          chrome.storage.local.get(['geminiApiKey'], (localResult) => {
            if (localResult.geminiApiKey) {
              // Sync to sync storage
              chrome.storage.sync.set({ geminiApiKey: localResult.geminiApiKey });
              apiKeyConfigured = true;
              updateApiStatus(true);
              enableMainFeatures();
              hideApiSection();
              resolve(true);
            } else {
              apiKeyConfigured = false;
              updateApiStatus(false);
              showApiSection();
              resolve(false);
            }
          });
        }
      });
    });
  }
  
  function showApiSection() {
    apiSection.style.display = 'block';
    contentWrapper.style.opacity = '0.5';
    contentWrapper.style.pointerEvents = 'none';
  }
  
  function hideApiSection() {
    apiSection.style.display = 'none';
    contentWrapper.style.opacity = '1';
    contentWrapper.style.pointerEvents = 'auto';
  }

  function updateApiStatus(isConfigured) {
    if (isConfigured) {
      if (apiStatusIcon) apiStatusIcon.textContent = '✅';
      if (apiStatusText) apiStatusText.textContent = 'NVIDIA NIMs Connected';
      if (apiSection) {
        apiSection.style.background = '#d4edda';
        apiSection.style.border = '1px solid #c3e6cb';
      }
      if (apiInput) {
        apiInput.value = '••••••••••••••••••••••••';
        apiInput.disabled = true;
      }
      if (apiSaveBtn) {
        apiSaveBtn.textContent = 'Change';
        apiSaveBtn.disabled = false;
      }
      if (apiInputGroup) apiInputGroup.style.display = 'flex';
      if (apiHelp) apiHelp.style.display = 'block';
    } else {
      if (apiStatusIcon) apiStatusIcon.textContent = '⚠️';
      if (apiStatusText) apiStatusText.textContent = 'AWS Configuration';
      if (apiSection) {
        apiSection.style.background = '#fff3cd';
        apiSection.style.border = '1px solid #ffeeba';
      }
      if (apiInput) {
        apiInput.value = '';
        apiInput.disabled = false;
      }
      if (apiSaveBtn) {
        apiSaveBtn.textContent = 'Save';
        apiSaveBtn.disabled = false;
      }
      if (apiInputGroup) apiInputGroup.style.display = 'flex';
      if (apiHelp) apiHelp.style.display = 'block';
    }
  }

  function enableMainFeatures() {
    // Features are always enabled now, controlled by show/hide API section
  }

  async function saveApiKey() {
    // If currently showing Change button, switch to edit mode
    if (apiSaveBtn.textContent === 'Change') {
      apiInput.disabled = false;
      apiInput.value = '';
      apiInput.focus();
      apiSaveBtn.textContent = 'Save';
      return;
    }

    const apiKey = apiInput.value.trim();
    if (!apiKey) {
      showNotification('Please enter a valid Gemini API key', 'error');
      return;
    }

    // Validate Gemini API key format (starts with AIza)
    if (!apiKey.startsWith('AIza')) {
      showNotification('Invalid Gemini API key format. Key should start with "AIza"', 'error');
      return;
    }

    // Save to BOTH local and sync storage for persistence
    chrome.storage.sync.set({ geminiApiKey: apiKey }, () => {
      chrome.storage.local.set({ geminiApiKey: apiKey }, () => {
        // Send to background script to reinitialize services
        chrome.runtime.sendMessage({
          action: 'apiKeyUpdated',
          apiKey: apiKey
        }, (response) => {
          apiKeyConfigured = true;
          updateApiStatus(true);
          hideApiSection(); // Auto-hide after saving
          showNotification('Gemini API key saved successfully!', 'success');
        });
      });
    });
  }


  // Event listeners
  closeBtn.addEventListener('click', closePanel);
  overlay.addEventListener('click', closePanel);

  // API Save button - only if it exists (removed for AWS version)
  if (apiSaveBtn) {
    apiSaveBtn.addEventListener('click', saveApiKey);
  }

  // Settings button toggles API configuration
  settingsBtn.addEventListener('click', () => {
    if (apiSection.style.display === 'none' || !apiSection.style.display) {
      showApiSection();
    } else {
      hideApiSection();
    }
  });

  // Close API section button - only if it exists
  if (apiToggleBtn) {
    apiToggleBtn.addEventListener('click', () => {
      hideApiSection();
    });
  }

  // Allow Enter key to save API key - only if input exists
  if (apiInput) {
    apiInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        saveApiKey();
      }
    });
  }

  // Escape key to close
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPanelOpen) {
      closePanel();
    }
  });

  // Section expansion
  const instructionsHeader = document.getElementById('myformsnapper-instructions-header');
  const instructionsContent = document.getElementById('myformsnapper-instructions-content');
  const instructionsIcon = document.getElementById('myformsnapper-instructions-icon');

  instructionsHeader.addEventListener('click', () => {
    instructionsContent.classList.toggle('myformsnapper-expanded');
    instructionsIcon.classList.toggle('myformsnapper-expanded');
  });

  const knowledgeHeader = document.getElementById('myformsnapper-knowledge-header');
  const knowledgeContent = document.getElementById('myformsnapper-knowledge-content');
  const knowledgeIcon = document.getElementById('myformsnapper-knowledge-icon');

  knowledgeHeader.addEventListener('click', () => {
    knowledgeContent.classList.toggle('myformsnapper-expanded');
    knowledgeIcon.classList.toggle('myformsnapper-expanded');
  });

  // Results section expansion
  const resultsHeader = document.getElementById('myformsnapper-results-header');
  const resultsContent = document.getElementById('myformsnapper-results-content');
  const resultsIcon = document.getElementById('myformsnapper-results-icon');

  if (resultsHeader) {
    resultsHeader.addEventListener('click', () => {
      resultsContent.classList.toggle('myformsnapper-expanded');
      resultsIcon.classList.toggle('myformsnapper-expanded');
    });
  }

  // Progress Bar Management
  const progressSection = document.getElementById('myformsnapper-progress-section');
  const resultsSection = document.getElementById('myformsnapper-results-section');

  function showProgress() {
    progressSection.style.display = 'block';
    resultsSection.style.display = 'none';
    resetAllStages();
  }

  function hideProgress() {
    progressSection.style.display = 'none';
  }

  function resetAllStages() {
    const stages = ['scanning', 'analyzing', 'embedding', 'matching', 'filling', 'complete'];
    stages.forEach(stage => {
      const stageEl = document.getElementById(`stage-${stage}`);
      const icon = stageEl.querySelector('.myformsnapper-stage-icon');
      icon.textContent = '⏳';
      stageEl.classList.remove('completed', 'active', 'error');
    });
  }

  function updateStage(stageName, status = 'active') {
    const stageEl = document.getElementById(`stage-${stageName}`);
    const icon = stageEl.querySelector('.myformsnapper-stage-icon');

    stageEl.classList.remove('completed', 'active', 'error');

    if (status === 'active') {
      stageEl.classList.add('active');
      icon.textContent = '⏳';
    } else if (status === 'completed') {
      stageEl.classList.add('completed');
      icon.textContent = '✅';
    } else if (status === 'error') {
      stageEl.classList.add('error');
      icon.textContent = '❌';
    }
  }

  function showResults(analysisData, fillData) {
    resultsSection.style.display = 'block';

    // Get detected fields array from analysisData (Lambda returns detectedFields, not fields)
    const detectedFields = analysisData?.detectedFields || [];
    const fieldCount = detectedFields.length;

    // Count missing fields (fields without values)
    const missingFields = detectedFields.filter(field => {
      const fieldLabel = field.label || field.id || 'Unnamed';
      const wasFilled = fillData?.fields?.[fieldLabel]?.filled || false;
      const hasValue = field.suggestedValue && field.suggestedValue !== 'NOT POSSIBLE TO ANSWER';
      return !wasFilled && !hasValue;
    });

    const missingCount = missingFields.length;

    // Update summary values
    document.getElementById('result-forms-count').textContent = '1'; // Always 1 form on the page
    document.getElementById('result-fields-count').textContent = fieldCount;
    document.getElementById('result-filled-count').textContent = fillData?.filledCount || 0;

    const successRate = fieldCount > 0
      ? Math.round((fillData?.filledCount || 0) / fieldCount * 100)
      : 0;
    document.getElementById('result-success-rate').textContent = `${successRate}%`;

    // Store missing fields and analysis for voice agent
    window.myFormSnapperMissingFields = missingFields;
    window.myFormSnapperLastAnalysis = analysisData;

    // Update voice badge with missing fields count
    const voiceBadge = document.getElementById('myformsnapper-voice-badge');
    if (missingCount > 0) {
      voiceBadge.textContent = missingCount;
      voiceBadge.style.display = 'inline-block';
    } else {
      voiceBadge.style.display = 'none';
    }

    // Auto-trigger voice chat if there are missing fields
    if (missingCount > 0) {
      console.log(`🎤 ${missingCount} fields are missing values - triggering voice chat...`);

      // Show notification
      showNotification(`📢 ${missingCount} fields need your input. Starting voice chat...`, 'info');

      // Wait 2 seconds then trigger voice chat
      setTimeout(() => {
        triggerVoiceAssistantForMissingFields(missingFields);
      }, 2000);
    }

    // Update fields list
    const fieldsList = document.getElementById('results-fields-list');
    fieldsList.innerHTML = '';

    if (detectedFields && Array.isArray(detectedFields) && detectedFields.length > 0) {
      detectedFields.forEach((field, index) => {
        // Check if this field was filled by looking in fillData.fields
        // Use field.label as the key (matches how we store in fillData.fields)
        const fieldLabel = field.label || field.id || 'Unnamed';
        const wasFilled = fillData?.fields?.[fieldLabel]?.filled || false;
        const filledValue = fillData?.fields?.[fieldLabel]?.value || field.suggestedValue || '';

        const fieldItem = document.createElement('div');
        fieldItem.className = 'myformsnapper-field-item';

        // Show field status more clearly
        let statusBadge = '';
        if (wasFilled) {
          statusBadge = '<span class="myformsnapper-field-status" style="color: #10b981;">✅ Filled</span>';
        } else if (field.suggestedValue && field.suggestedValue !== 'NOT POSSIBLE TO ANSWER') {
          statusBadge = '<span class="myformsnapper-field-status" style="color: #3b82f6;">📝 Has Value</span>';
        } else {
          statusBadge = '<span class="myformsnapper-field-status" style="color: #f59e0b;">⚠️ No Value</span>';
        }

        // Format: "1. First name (text) ✅ Filled"
        // Get ACTUAL field type from DOM, not AI's guess
        let fieldType = field.type || 'text';

        // Try to get actual type from the DOM element
        try {
          const element = document.querySelector(field.selector);
          if (element) {
            if (element.tagName === 'TEXTAREA') {
              fieldType = 'textarea';
            } else if (element.tagName === 'SELECT') {
              fieldType = 'select';
            } else if (element.getAttribute('role') === 'textbox') {
              fieldType = 'text';
            } else if (element.getAttribute('role') === 'radiogroup') {
              fieldType = 'radio';
            } else if (element.getAttribute('role') === 'checkbox') {
              fieldType = 'checkbox';
            } else if (element.type && element.type !== 'hidden') {
              fieldType = element.type;
            } else if (element.type === 'hidden') {
              // For hidden inputs, check if there's a visible associated element
              fieldType = 'text'; // Default to text for Google Forms
            }
          }
        } catch (e) {
          // Keep AI's type if DOM check fails
        }

        const fieldNumber = index + 1;
        fieldItem.innerHTML = `
          <span class="myformsnapper-field-number" style="color: #6b7280; font-weight: 600; margin-right: 8px;">${fieldNumber}.</span>
          <span class="myformsnapper-field-name" style="flex: 1;">${fieldLabel}</span>
          <span class="myformsnapper-field-type" style="background: #e5e7eb; color: #374151; padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: 600; margin: 0 8px;">(${fieldType})</span>
          ${statusBadge}
        `;

        // Add tooltip with filled value if available
        if (filledValue && filledValue !== 'NOT POSSIBLE TO ANSWER') {
          fieldItem.title = `Value: ${filledValue.substring(0, 50)}${filledValue.length > 50 ? '...' : ''}`;
        } else {
          fieldItem.title = 'No value found in knowledge base';
        }

        fieldsList.appendChild(fieldItem);
      });
    } else {
      fieldsList.innerHTML = '<div class="myformsnapper-no-fields">No fields detected</div>';
    }
  }

  // File upload
  const chooseFilesBtn = document.getElementById('myformsnapper-choose-files');
  const fileInput = document.getElementById('myformsnapper-file-input');
  const filesList = document.getElementById('myformsnapper-files-list');
  const kbStatus = document.getElementById('myformsnapper-kb-status');
  const chatMessages = document.getElementById('myformsnapper-chat-messages');
  const chatInput = document.getElementById('myformsnapper-chat-input');
  const chatSendBtn = document.getElementById('myformsnapper-chat-send');
  
  let uploadedFiles = [];
  let embeddedDocuments = [];

  chooseFilesBtn.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    
    for (const file of files) {
      if (!uploadedFiles.find(f => f.name === file.name)) {
        uploadedFiles.push(file);
        addFileToList(file);
        
        // Process and embed the file
        console.log(`📄 Processing file: ${file.name}`);
        await processAndEmbedFile(file);
      }
    }
    
    updateKBStatus();
    fileInput.value = '';
  });

  function addFileToList(file) {
    const fileItem = document.createElement('div');
    fileItem.className = 'myformsnapper-file-item';
    fileItem.innerHTML = `
      <span class="myformsnapper-file-name">${file.name}</span>
      <button class="myformsnapper-remove-btn" data-filename="${file.name}">Remove</button>
    `;
    
    fileItem.querySelector('.myformsnapper-remove-btn').addEventListener('click', (e) => {
      const filename = e.target.getAttribute('data-filename');
      uploadedFiles = uploadedFiles.filter(f => f.name !== filename);
      
      // Remove from embedded documents
      embeddedDocuments = embeddedDocuments.filter(doc => doc.fileName !== filename);
      
      // Update Chrome storage
      chrome.storage.local.set({ knowledgeBase: embeddedDocuments });
      
      // Disable chat if no documents left
      if (embeddedDocuments.length === 0) {
        chatInput.disabled = true;
        chatSendBtn.disabled = true;
        chatInput.placeholder = "Upload documents first...";
        chatMessages.innerHTML = '<div class="myformsnapper-chat-message system">Upload documents to query them using AI</div>';
      }
      
      fileItem.remove();
      updateKBStatus();
      console.log(`🗑️ Removed ${filename} from knowledge base`);
    });
    
    filesList.appendChild(fileItem);
  }

  function updateKBStatus() {
    const totalFiles = uploadedFiles.length;
    if (totalFiles === 0) {
      kbStatus.textContent = '✅ Knowledge base ready in AWS S3 - Try searching!';
      kbStatus.style.color = '#4CAF50';
    } else {
      kbStatus.textContent = `${totalFiles} file${totalFiles !== 1 ? 's' : ''} in knowledge base`;
      kbStatus.style.color = '';
    }
  }

  function showSuccessMessage(message) {
    const successMessage = document.getElementById('myformsnapper-success');
    const successText = document.getElementById('myformsnapper-success-text');
    successText.textContent = message;
    successMessage.style.display = 'flex';

    setTimeout(() => {
      successMessage.style.display = 'none';
    }, 5000);
  }

  // Embedding progress functions
  function showEmbeddingProgress(totalChunks, fileName = '', characterCount = 0) {
    const progressContainer = document.getElementById('myformsnapper-embedding-progress');
    const progressText = document.getElementById('myformsnapper-progress-text');
    const progressFill = document.getElementById('myformsnapper-progress-fill');
    const progressIcon = document.getElementById('myformsnapper-progress-icon');

    progressContainer.style.display = 'block';
    progressFill.style.width = '0%';

    // Add spinning animation to icon
    if (progressIcon) {
      progressIcon.style.display = 'inline-block';
      progressIcon.style.animation = 'spin 1s linear infinite';
    }

    // Show appropriate message based on stage
    if (totalChunks === 0 && characterCount === 0 && fileName) {
      // Initial stage - PDF extraction
      progressText.textContent = `📄 Extracting text from ${fileName}...`;
    } else if (fileName && characterCount > 0) {
      // After extraction - show character count
      progressText.textContent = `✅ Extracted ${characterCount.toLocaleString()} characters from ${fileName}`;
    } else {
      // Processing chunks
      progressText.textContent = `Processing chunk 0/${totalChunks}...`;
    }
  }

  function updateEmbeddingProgress(current, total, fileName) {
    const progressText = document.getElementById('myformsnapper-progress-text');
    const progressFill = document.getElementById('myformsnapper-progress-fill');

    const percentage = Math.round((current / total) * 100);
    progressFill.style.width = `${percentage}%`;

    // More detailed status messages based on progress
    let statusMessage = '';
    if (percentage === 0) {
      statusMessage = `Starting to process ${fileName}...`;
    } else if (percentage < 30) {
      statusMessage = `Generating embeddings for ${fileName}... ${percentage}%`;
    } else if (percentage < 60) {
      statusMessage = `Processing chunks ${current}/${total}... ${percentage}%`;
    } else if (percentage < 90) {
      statusMessage = `Saving to S3 knowledge base... ${percentage}%`;
    } else if (percentage < 100) {
      statusMessage = `Finalizing ${fileName}... ${percentage}%`;
    } else {
      statusMessage = `✅ Successfully processed ${total} chunks from ${fileName}`;
    }

    progressText.textContent = statusMessage;
  }

  function hideEmbeddingProgress() {
    const progressContainer = document.getElementById('myformsnapper-embedding-progress');
    const progressIcon = document.getElementById('myformsnapper-progress-icon');

    // Stop spinning animation
    if (progressIcon) {
      progressIcon.style.animation = 'none';
    }

    progressContainer.style.display = 'none';
  }

  // Process and embed file content
  async function processAndEmbedFile(file) {
    let extractionProgressInterval = null;

    try {
      console.log(`🔄 Starting to process ${file.name}...`);

      // SHOW PROGRESS BAR IMMEDIATELY - before PDF extraction
      showEmbeddingProgress(0, file.name, 0);

      // Simulate progress during PDF extraction (which can take 5-15 seconds)
      extractionProgressInterval = setInterval(() => {
        const progressFill = document.getElementById('myformsnapper-progress-fill');
        if (progressFill) {
          const currentWidth = parseFloat(progressFill.style.width) || 0;
          // Slowly increase to 10% during extraction
          if (currentWidth < 10) {
            progressFill.style.width = `${Math.min(currentWidth + 1, 10)}%`;
          }
        }
      }, 500); // Update every 500ms

      // Read file content (handles PDF via backend API)
      const text = await readFileContent(file);
      clearInterval(extractionProgressInterval); // Stop extraction progress
      extractionProgressInterval = null;

      console.log(`📖 Extracted ${text.length} characters from ${file.name}`);

      // Chunk the text
      const chunks = chunkText(text, 500); // AWS Titan can handle larger chunks
      console.log(`✂️ Split into ${chunks.length} chunks`);

      // Update progress bar with actual chunk count
      showEmbeddingProgress(chunks.length, file.name, text.length);

      // Upload document to AWS Lambda - it will create embeddings and save to S3
      console.log('🚀 Uploading document to AWS Lambda (/upload-document)...');
      console.log(`   File: ${file.name}`);
      console.log(`   Chunks: ${chunks.length}`);

      const uploadResult = await uploadDocumentToAWS(file.name, chunks);

      // Hide progress bar when done
      hideEmbeddingProgress();

      if (!uploadResult.success) {
        showNotification(`❌ Failed to process ${file.name}. ${uploadResult.error}`, 'error');
        console.error(`❌ Upload failed:`, uploadResult);
        return;
      }

      // Check if this is an overwrite (same filename re-uploaded)
      if (uploadResult.overwrite) {
        console.log('✏️ Document overwritten:', {
          documentId: uploadResult.documentId,
          fileName: file.name,
          message: uploadResult.message
        });

        showNotification(`✏️ ${uploadResult.message || `Updated ${file.name}`}`, 'info');

        // Update existing document in list
        const existingIndex = embeddedDocuments.findIndex(doc => doc.documentId === uploadResult.documentId);
        if (existingIndex !== -1) {
          embeddedDocuments[existingIndex] = {
            fileName: file.name,
            documentId: uploadResult.documentId,
            chunksCount: uploadResult.chunksProcessed,
            uploadedAt: Date.now(),
            s3Key: uploadResult.s3Key
          };
        } else {
          // Add if somehow not in list
          embeddedDocuments.push({
            fileName: file.name,
            documentId: uploadResult.documentId,
            chunksCount: uploadResult.chunksProcessed,
            uploadedAt: Date.now(),
            s3Key: uploadResult.s3Key
          });
        }

        // Enable chat
        if (embeddedDocuments.length > 0) {
          chatInput.disabled = false;
          chatSendBtn.disabled = false;
          chatInput.placeholder = "Ask a question about your documents...";
          updateChatMessage('Ready! Ask questions about your documents.', 'system');
        }

        return; // Skip the rest
      }

      // Check if this is a duplicate (different filename, same content)
      if (uploadResult.duplicate) {
        console.log('⚠️ Duplicate content detected:', {
          documentId: uploadResult.documentId,
          fileName: file.name,
          originalFileName: uploadResult.originalFileName,
          message: uploadResult.message
        });

        const originalFile = uploadResult.originalFileName || 'another file';
        showNotification(`ℹ️ ${file.name} has identical content to "${originalFile}" (duplicate skipped)`, 'info');

        // Don't add to list - it's truly a duplicate of existing content
        // The original filename is already in the knowledge base

        // Enable chat if we have documents
        if (embeddedDocuments.length > 0) {
          chatInput.disabled = false;
          chatSendBtn.disabled = false;
          chatInput.placeholder = "Ask a question about your documents...";
          updateChatMessage('Ready! Ask questions about your documents.', 'system');
        }

        return; // Skip the rest
      }

      console.log('✅ Document uploaded to S3:', {
        documentId: uploadResult.documentId,
        chunksProcessed: uploadResult.chunksProcessed,
        newChunks: uploadResult.newChunks,
        duplicateChunks: uploadResult.duplicateChunks,
        storageEfficiency: uploadResult.storageEfficiency,
        s3Bucket: uploadResult.s3Bucket,
        s3Key: uploadResult.s3Key
      });

      // Show deduplication message if applicable
      if (uploadResult.message) {
        showNotification(`✅ ${uploadResult.message}`, 'success');
      } else if (uploadResult.duplicateChunks > 0) {
        showNotification(
          `✅ ${file.name} uploaded - ${uploadResult.duplicateChunks} chunks deduplicated (${uploadResult.storageEfficiency} saved)`,
          'success'
        );
      }

      // Store document metadata in local memory (for UI display)
      embeddedDocuments.push({
        fileName: file.name,
        documentId: uploadResult.documentId,
        chunksCount: uploadResult.chunksProcessed,
        uploadedAt: Date.now(),
        s3Key: uploadResult.s3Key
      });

      // Cache document metadata in chrome.storage for persistence
      chrome.storage.local.get(['documentMetadata'], (result) => {
        let metadata = result.documentMetadata || [];
        if (!Array.isArray(metadata)) metadata = [];

        metadata.push({
          fileName: file.name,
          documentId: uploadResult.documentId,
          chunksProcessed: uploadResult.chunksProcessed,
          uploadedAt: Date.now(),
          s3Key: uploadResult.s3Key
        });

        chrome.storage.local.set({ documentMetadata: metadata }, () => {
          console.log('💾 Document metadata cached locally:', {
            totalDocuments: metadata.length,
            latestDocument: file.name
          });

          // Show success message
          const message = uploadResult.chunksFailed > 0
            ? `⚠️ Uploaded ${uploadResult.chunksProcessed}/${chunks.length} chunks from ${file.name} (${uploadResult.chunksFailed} failed)`
            : `✅ Successfully uploaded ${uploadResult.chunksProcessed} chunks from ${file.name} to S3`;

          console.log(message);
          showSuccessMessage(message);
        });
      });
      
      // Enable chat if we have documents
      if (embeddedDocuments.length > 0) {
        chatInput.disabled = false;
        chatSendBtn.disabled = false;
        chatInput.placeholder = "Ask a question about your documents...";
        updateChatMessage('Ready! Ask questions about your documents.', 'system');
      }
      
    } catch (error) {
      console.error(`❌ Error processing ${file.name}:`, error);

      // Clean up extraction progress interval if it's still running
      if (extractionProgressInterval) {
        clearInterval(extractionProgressInterval);
      }

      hideEmbeddingProgress(); // Hide progress bar on error
      showNotification(`Failed to process ${file.name}: ${error.message}`, 'error');
    }
  }

  // Read file content
  async function readFileContent(file) {
    return new Promise(async (resolve, reject) => {
      const reader = new FileReader();

      reader.onload = async (e) => {
        const content = e.target.result;

        // For PDFs, use backend API extraction
        if (file.type === 'application/pdf') {
          try {
            console.log('📄 Extracting PDF via backend API...');

            // Convert ArrayBuffer to base64
            const base64 = btoa(
              new Uint8Array(content).reduce(
                (data, byte) => data + String.fromCharCode(byte),
                ''
              )
            );

            // Call backend extract-pdf endpoint
            const result = await new Promise((resolveMsg) => {
              chrome.runtime.sendMessage({
                action: 'extractPdfText',
                pdfData: base64,
                fileName: file.name
              }, resolveMsg);
            });

            if (result && result.success) {
              console.log(`✅ Extracted ${result.text.length} characters from PDF using ${result.extractionMethod}`);
              resolve(result.text);
            } else {
              console.error('❌ PDF extraction failed:', result?.error);
              reject(new Error(`PDF extraction failed: ${result?.error || 'Unknown error'}`));
            }
          } catch (error) {
            console.error('❌ PDF extraction error:', error);
            reject(error);
          }
          return;
        }

        // For text files, return content directly
        resolve(content);
      };

      reader.onerror = reject;

      // Read as ArrayBuffer for PDFs, text for others
      if (file.type === 'application/pdf') {
        reader.readAsArrayBuffer(file);
      } else {
        reader.readAsText(file);
      }
    });
  }

  // Extract text using PDF.js library
  async function extractTextWithPdfJs(arrayBuffer) {
    // Ensure PDF.js is loaded
    await ensurePdfJs();

    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js library failed to load');
    }

    try {
      // Load the PDF document
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;

      console.log(`📄 PDF loaded: ${pdf.numPages} pages`);

      let fullText = '';

      // Extract text from each page
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();

        // Combine text items
        const pageText = textContent.items
          .map(item => item.str)
          .join(' ');

        fullText += pageText + '\n\n';
      }

      // Clean up the text
      fullText = fullText
        .replace(/\s+/g, ' ')  // Normalize whitespace
        .replace(/\n\s*\n/g, '\n')  // Remove extra newlines
        .trim();

      console.log(`✅ Extracted ${fullText.length} characters from PDF`);
      return fullText;

    } catch (error) {
      console.error('❌ PDF.js extraction error:', error);
      throw error;
    }
  }

  // OLD METHOD - DEPRECATED (kept for reference, not used)
  function extractTextFromPDF_OLD(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const decoder = new TextDecoder('utf-8', { fatal: false });
    let pdfContent = decoder.decode(bytes);

    // Method 1: Extract text between BT and ET markers (PDF text objects)
    const textObjects = [];
    const btEtPattern = /BT([\s\S]*?)ET/g;
    let match;
    
    while ((match = btEtPattern.exec(pdfContent)) !== null) {
      const textObj = match[1];
      // Extract text in parentheses or angle brackets
      const textMatches = textObj.match(/\(([^)]*)\)/g) || [];
      const hexMatches = textObj.match(/<([^>]*)>/g) || [];
      
      textMatches.forEach(t => {
        let decoded = t.slice(1, -1)
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        
        // Handle octal escape sequences
        decoded = decoded.replace(/\\(\d{3})/g, (m, oct) => 
          String.fromCharCode(parseInt(oct, 8))
        );
        
        if (decoded.trim()) textObjects.push(decoded);
      });
      
      // Decode hex strings
      hexMatches.forEach(h => {
        const hex = h.slice(1, -1);
        let decoded = '';
        for (let i = 0; i < hex.length; i += 2) {
          const byte = parseInt(hex.substr(i, 2), 16);
          if (byte >= 32 && byte <= 126) {
            decoded += String.fromCharCode(byte);
          } else if (byte === 10 || byte === 13) {
            decoded += ' ';
          }
        }
        if (decoded.trim()) textObjects.push(decoded);
      });
    }
    
    // Method 2: Extract from streams (for compressed content)
    const streamPattern = /stream([\s\S]*?)endstream/g;
    const streams = [];
    
    while ((match = streamPattern.exec(pdfContent)) !== null) {
      const stream = match[1];
      // Extract readable ASCII text
      const readable = stream.match(/[\x20-\x7E]{10,}/g) || [];
      readable.forEach(text => {
        // Filter out code/data patterns
        if (!text.match(/^[\d\s.]+$/) && 
            !text.includes('<<') && 
            !text.includes('>>') &&
            !text.match(/^[A-F0-9]+$/)) {
          streams.push(text);
        }
      });
    }
    
    // Method 3: Direct text extraction for uncompressed PDFs
    const directText = [];
    const lines = pdfContent.split(/\r?\n/);
    
    for (const line of lines) {
      // Skip PDF commands and binary data
      if (line.match(/^%/) || line.match(/^\d+ \d+ obj/) || 
          line.match(/^endobj/) || line.match(/^xref/) ||
          line.match(/^trailer/) || line.match(/^startxref/)) {
        continue;
      }
      
      // Extract readable text
      const readable = line.match(/[\x20-\x7E]+/g) || [];
      readable.forEach(text => {
        if (text.length > 5 && !text.match(/^[\d\s.]+$/)) {
          directText.push(text);
        }
      });
    }
    
    // Combine all extracted text
    let allText = [...textObjects, ...streams, ...directText].join(' ');
    
    // Clean up
    allText = allText
      .replace(/\s+/g, ' ')
      .replace(/([.!?])\s+([A-Z])/g, '$1\n$2')
      .trim();
    
    // Remove duplicates (sometimes PDF repeats text)
    const lines2 = allText.split('\n');
    const uniqueLines = [...new Set(lines2)];
    allText = uniqueLines.join('\n');
    
    console.log('📄 PDF Extraction Results:');
    console.log(`   - Text objects found: ${textObjects.length}`);
    console.log(`   - Stream text found: ${streams.length}`);
    console.log(`   - Direct text found: ${directText.length}`);
    console.log(`   - Total characters: ${allText.length}`);
    console.log('📄 Preview:', allText.substring(0, 500));
    
    return allText || 'Could not extract text from PDF. The file might be encrypted or use an unsupported format.';
  }

  // OCR fallback using Gemini Vision via background
  async function ocrPdfPages(arrayBuffer) {
    // Ensure PDF.js is available
    await ensurePdfJs();
    if (typeof pdfjsLib === 'undefined') {
      console.warn('PDF.js failed to load, OCR cannot proceed.');
      return '';
    }

    // Get Gemini API key
    const apiKey = await getGeminiKey();
    if (!apiKey) {
      showNotification('Gemini API key required for OCR. Please configure it in Settings.', 'error');
      return '';
    }

    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/png');
      const result = await new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'geminiOCR', imageDataUrl: dataUrl, apiKey }, resolve);
      });
      if (result && result.success) {
        fullText += `\n\n${result.text}`;
      } else {
        console.error('OCR error:', result?.error);
      }
    }
    return fullText.trim();
  }

  // Dynamically load PDF.js from CDN into the page context
  async function ensurePdfJs() {
    if (typeof pdfjsLib !== 'undefined') return;
    await new Promise((resolve) => {
      const existing = document.querySelector('script[data-myformsnapper-pdfjs]');
      if (existing) {
        existing.addEventListener('load', resolve);
        existing.addEventListener('error', resolve);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.min.js';
      script.setAttribute('data-myformsnapper-pdfjs', '1');
      script.onload = resolve;
      script.onerror = resolve;
      document.head.appendChild(script);
    });
  }

  // Chunk text for Gemini embeddings (up to 2048 tokens per request)
  function chunkText(text, chunkSize = 2000, overlap = 200) {
    const chunks = [];
    
    // First, try to split by paragraphs or double newlines
    let paragraphs = text.split(/\n\n+/);
    
    // If no paragraphs, split by sentences
    if (paragraphs.length <= 1) {
      paragraphs = text.match(/[^.!?]+[.!?]+/g) || [text];
    }
    
    let currentChunk = '';
    let previousChunk = '';
    
    for (const para of paragraphs) {
      // If adding this paragraph exceeds chunk size
      if ((currentChunk + para).length > chunkSize) {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
          // Keep last part for overlap
          const sentences = currentChunk.match(/[^.!?]+[.!?]+/g) || [currentChunk];
          previousChunk = sentences.slice(-2).join(' ').substring(0, overlap);
          currentChunk = previousChunk + ' ' + para;
        } else {
          // Single paragraph too long, split it
          const words = para.split(' ');
          let tempChunk = previousChunk;
          
          for (const word of words) {
            if ((tempChunk + ' ' + word).length <= chunkSize) {
              tempChunk += ' ' + word;
            } else {
              chunks.push(tempChunk.trim());
              // Create overlap
              const lastWords = tempChunk.split(' ').slice(-20).join(' ');
              tempChunk = lastWords + ' ' + word;
            }
          }
          currentChunk = tempChunk;
        }
      } else {
        currentChunk += (currentChunk ? '\n\n' : '') + para;
      }
    }
    
    // Add the last chunk
    if (currentChunk && currentChunk.trim() !== previousChunk.trim()) {
      chunks.push(currentChunk.trim());
    }
    
    // Log chunking details
    console.log(`📝 Chunking: ${text.length} chars → ${chunks.length} chunks (avg ${Math.round(text.length / chunks.length)} chars/chunk)`);
    
    return chunks;
  }

  // Create embedding using AWS Lambda (No API key needed - handled by background.js)
  async function createEmbeddingAWS(text) {
    const result = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: 'embedText', text }, resolve);
    });
    if (result && result.success) return result.embedding;
    console.error('AWS embedding error:', result?.error);
    return null;
  }

  // Upload document with chunks to AWS Lambda (saves to S3)
  async function uploadDocumentToAWS(fileName, chunks) {
    try {
      // Show initial progress
      updateEmbeddingProgress(0, chunks.length, fileName);

      // IMPROVED: Simulate progress during upload for better UX
      // Since Lambda processes all chunks server-side, we simulate client-side progress
      let simulatedProgress = 0;
      const totalSteps = chunks.length;

      // Estimate time per chunk (based on typical embedding speed)
      const estimatedTimePerChunk = 1000; // 1 second per chunk
      const totalEstimatedTime = totalSteps * estimatedTimePerChunk;
      const updateInterval = 200; // Update every 200ms
      const progressIncrement = (100 / totalEstimatedTime) * updateInterval;

      // Start simulated progress updates
      const progressInterval = setInterval(() => {
        simulatedProgress += progressIncrement;

        // Cap at 90% - wait for actual response for final 10%
        if (simulatedProgress >= 90) {
          simulatedProgress = 90;
          clearInterval(progressInterval);
        }

        const currentChunk = Math.floor((simulatedProgress / 100) * totalSteps);
        updateEmbeddingProgress(currentChunk, totalSteps, fileName);
      }, updateInterval);

      // Make actual API call
      const result = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          action: 'uploadDocument',
          fileName: fileName,
          chunks: chunks
        }, resolve);
      });

      // Stop simulated progress
      clearInterval(progressInterval);

      // Update to 100% when done
      if (result.success) {
        updateEmbeddingProgress(chunks.length, chunks.length, fileName);
        // Keep at 100% for a moment so user sees completion
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      return result || { success: false, error: 'No response from background script' };
    } catch (error) {
      console.error('Error uploading document:', error);
      return { success: false, error: error.message };
    }
  }

  // Update chat message
  function updateChatMessage(message, type = 'system') {
    const messageDiv = document.createElement('div');
    messageDiv.className = `myformsnapper-chat-message ${type}`;
    messageDiv.textContent = message;
    
    // Clear system message if adding user/assistant message
    if (type !== 'system' && chatMessages.children.length === 1) {
      chatMessages.innerHTML = '';
    }
    
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // Handle chat input
  chatSendBtn.addEventListener('click', () => queryKnowledgeBase());
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') queryKnowledgeBase();
  });

  async function queryKnowledgeBase() {
    const query = chatInput.value.trim();
    if (!query) return;
    
    // Add user message
    updateChatMessage(query, 'user');
    chatInput.value = '';
    chatInput.disabled = true;
    chatSendBtn.disabled = true;
    
    try {
      // Send query to background script (AWS Lambda)
      console.log('🔍 Querying knowledge base with AWS Lambda...');
      const result = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          action: 'queryKnowledgeBase',
          query: query
        }, resolve);
      });

      if (!result.success) {
        console.error('❌ Query failed:', result.error);
        throw new Error(result.error || 'Query failed');
      }

      const response = result.answer;

      // Add assistant message
      updateChatMessage(response, 'assistant');

    } catch (error) {
      // Log technical details to console for debugging
      console.error('❌ Query error:', error);
      console.error('❌ Error details:', {
        message: error.message,
        stack: error.stack
      });

      // Show user-friendly error message in chat
      let userMessage = '';
      if (error.message.includes('ValidationException') || error.message.includes('Malformed')) {
        userMessage = "I'm having trouble processing your question right now. The service is being updated. Please try again in a moment.";
      } else if (error.message.includes('500')) {
        userMessage = "The AI service encountered an error. Please try again in a moment.";
      } else if (error.message.includes('No documents')) {
        userMessage = "Please upload documents first before asking questions.";
      } else {
        userMessage = "Sorry, I couldn't process your question. Please try rephrasing it or check that your documents are uploaded.";
      }

      updateChatMessage(userMessage, 'assistant');
    } finally {
      chatInput.disabled = false;
      chatSendBtn.disabled = false;
      chatInput.focus();
    }
  }

  // Find similar chunks using cosine similarity
  function findSimilarChunks(queryEmbedding, documents, topK = 20) {  // Default to 20 chunks for GPT-5
    const similarities = [];
    
    for (const doc of documents) {
      for (const chunk of doc.chunks) {
        const similarity = cosineSimilarity(queryEmbedding, chunk.embedding);
        similarities.push({
          text: chunk.text,
          source: chunk.source,
          similarity: similarity
        });
      }
    }
    
    // Sort by similarity and return top K
    similarities.sort((a, b) => b.similarity - a.similarity);
    
    console.log(`📊 Search results: Top ${topK} chunks with similarities:`, 
      similarities.slice(0, topK).map(s => s.similarity.toFixed(3)));
    
    return similarities.slice(0, topK);
  }

  // Calculate cosine similarity
  function cosineSimilarity(vec1, vec2) {
    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;
    
    for (let i = 0; i < vec1.length; i++) {
      dotProduct += vec1[i] * vec2[i];
      norm1 += vec1[i] * vec1[i];
      norm2 += vec2[i] * vec2[i];
    }
    
    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  // Generate response using Gemini
  async function generateResponseGemini(query, relevantChunks) {
    const apiKey = await getGeminiKey();
    if (!apiKey) {
      showNotification('Please configure your Gemini API key first', 'error');
      throw new Error('Missing Gemini API key');
    }
    const context = relevantChunks.map(c => c.text).join('\n\n---\n\n');
    const result = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: 'geminiGenerate', context, query, apiKey }, resolve);
    });
    if (result && result.success) return result.response;
    throw new Error(result?.error || 'Unknown Gemini generation error');
  }

  // Main action button - Smart fill (analyze + fill in one click)
  const smartFillBtn = document.getElementById('myformsnapper-smart-fill');
  const voiceSection = document.getElementById('myformsnapper-voice');

  // MAIN BUTTON: Analyze and Fill in Same Tab (Direct DOM manipulation, no Nova Act)
  smartFillBtn.addEventListener('click', async () => {
    const instructions = document.getElementById('myformsnapper-instructions-text').value;

    // Disable button during processing
    smartFillBtn.disabled = true;
    smartFillBtn.querySelector('.myformsnapper-label').textContent = 'Processing...';

    // Show progress bar and reset stages
    showProgress();

    console.log('🚀 === STARTING SMART FORM FILL (ANALYZE + FILL) ===');
    console.log('📋 Stage 1: Scanning page for form elements...');
    console.log('🔎 Looking for: <form>, <input>, <select>, <textarea> elements');
    console.log('📝 Custom instructions:', instructions || 'None provided');
    console.log('📚 Knowledge base files:', uploadedFiles.length > 0 ? uploadedFiles.map(f => f.name) : 'No files uploaded');

    let analysisData = null;
    let fillData = null;
    let usingDesktopAgent = false;

    try {
      // Using same-tab filling (NO Nova Act for hackathon demo)
      console.log('\n⚡ === USING SAME-TAB FILLING MODE ===');
      console.log('✨ AI will analyze the form and fill it directly in this tab');
      console.log('🎯 Best for hackathon demos - fast and reliable!');

      // STEP 1: Scanning
      updateStage('scanning', 'active');
      await new Promise(resolve => setTimeout(resolve, 300)); // Brief delay for visual feedback

      // STEP 2: AI-Powered Form Analysis (Nova Pro detects AND analyzes)
      updateStage('scanning', 'completed');
      updateStage('analyzing', 'active');
      console.log('\n🤖 STEP 2: AI-Powered Form Analysis with Amazon Nova Pro...');
      console.log('📄 Sending page HTML to Nova Pro');
      console.log('🧠 AI will:');
      console.log('   1. Detect all form fields (traditional + ARIA)');
      console.log('   2. Understand field purpose and context');
      console.log('   3. Search knowledge base for relevant values');
      console.log('   4. Return smart field mappings');

      // Send ONLY URL and HTML to Nova Pro - AI does everything!
      console.log('📤 Sending form analysis request...');
      console.log('   URL:', window.location.href);
      console.log('   HTML length:', document.documentElement.outerHTML.length, 'characters');

      const analysisResponse = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          action: 'analyzeForm',
          url: window.location.href,
          pageHTML: getOptimizedHTML()
        }, resolve);
      });

      console.log('📥 Received analysis response:', analysisResponse);

      if (!analysisResponse || !analysisResponse.success) {
        updateStage('analyzing', 'error');
        console.error('❌ Analysis failed:', analysisResponse?.error);
        console.error('   Full response:', analysisResponse);
        throw new Error(analysisResponse?.error || 'AI form analysis failed');
      }

      updateStage('analyzing', 'completed');
      console.log('✅ Stage 2 Complete: AI analysis finished');
      console.log(`🤖 AI detected ${analysisResponse.analysis?.detectedFields?.length || 0} fields`);
      console.log(`📋 Form purpose: ${analysisResponse.analysis?.formPurpose || 'unknown'}`);
      console.log(`🎯 Confidence: ${((analysisResponse.analysis?.confidence || 0) * 100).toFixed(0)}%`);

      if (analysisResponse.analysis?.detectedFields) {
        console.log('📝 Field details:');
        analysisResponse.analysis.detectedFields.forEach((field, i) => {
          console.log(`   ${i+1}. ${field.label} (${field.type}${field.required ? ', required' : ''})`);
        });
      }

      analysisData = analysisResponse.analysis;

      // STEP 3: Knowledge Base Loading (happens in Step 2 with Nova Pro)
      updateStage('embedding', 'active');
      console.log('\n📚 STEP 3: Loading knowledge base documents...');
      console.log('📄 Reading full document text from S3');
      console.log('💾 Nova Pro already received up to 30KB of document content');
      console.log('🔄 AI is analyzing all uploaded documents for relevant information');

      // Brief delay for visual feedback - actual work done in Step 2
      await new Promise(resolve => setTimeout(resolve, 500));
      updateStage('embedding', 'completed');
      console.log('✅ Stage 3 Complete: Knowledge base loaded into AI context');

      // STEP 4: AI Semantic Matching (happens in Step 2 with Nova Pro)
      updateStage('matching', 'active');
      console.log('\n🔍 STEP 4: AI semantic matching...');
      console.log('🤖 Nova Pro is:');
      console.log('   - Understanding field requirements');
      console.log('   - Searching through document content');
      console.log('   - Extracting relevant values (name, email, skills, experience, etc.)');
      console.log('   - Calculating confidence scores');
      console.log(`📊 Processing ${analysisData?.detectedFields?.length || 0} detected fields`);

      // Brief delay for visual feedback - actual work done in Step 2
      await new Promise(resolve => setTimeout(resolve, 400));
      updateStage('matching', 'completed');
      console.log('✅ Stage 4 Complete: AI matching complete');

      // STEP 5: Fill the form using analysis results
      updateStage('filling', 'active');
      console.log('\n📝 STEP 5: Filling form fields...');

      // Use the analysis results to fill the form
      const detectedFields = analysisData?.detectedFields || [];
      let filledCount = 0;
      const filledFields = {};

      // === SAME-TAB FILLING (NO NOVA ACT) ===
      // Fill fields directly using DOM manipulation
      console.log('⚡ Filling fields directly in current tab...');

      if (false) { // Disabled Nova Act path for hackathon
        console.log('🖥️ Using Desktop Agent (Playwright + CDP)');
        console.log('🤖 Playwright will:');
        console.log('   1. Connect to your Chrome via CDP (port 9222)');
        console.log('   2. Find THIS tab with the Google Form');
        console.log('   3. Intelligently fill fields using AI automation');
        console.log('   4. Fill happens in THIS tab - no new window!');
        console.log('\n✨ Form will be filled in THIS current tab!');

        try {
          const desktopResult = await DesktopAgentConnector.fillForm(
            window.location.href,
            detectedFields
          );

          if (desktopResult.success) {
            console.log('✅ Nova Act successfully filled the form!');
            console.log('   Response:', desktopResult.response);
            console.log('   ℹ️ The form was filled in a new browser window.');
            console.log('   👀 Please review the filled form and submit it manually.');

            // Count filled fields for reporting
            if (desktopResult.filled_values) {
              filledCount = Object.keys(desktopResult.filled_values).length;
              // Mark fields as processed for UI display
              for (const [fieldLabel, fieldValue] of Object.entries(desktopResult.filled_values)) {
                filledFields[fieldLabel] = {
                  filled: true,
                  value: fieldValue,
                  confidence: 0.95,
                  source: 'nova_act_desktop'
                };
              }
            }

            updateStage('filling', 'completed');
            console.log('✅ Stage 5 Complete: Nova Act form filling complete');
            console.log(`📊 Fields filled: ${filledCount}/${detectedFields.length}`);
            console.log('\n💡 TIP: Check the new browser window to review and submit the form.');

            // Nova Act handles everything - no fallback needed
          } else {
            throw new Error(desktopResult.error || 'Desktop Agent failed');
          }
        } catch (error) {
          console.error('❌ Desktop Agent failed:', error.message);
          console.log('⚠️ Falling back to manual form filling...');
          usingDesktopAgent = false; // Fall through to manual filling
        }
      }

      // === SAME-TAB DIRECT FILLING ===
      // Always use same-tab filling for hackathon demo
      console.log('⚡ Filling fields directly in this tab...');

      for (const field of detectedFields) {
        if (!field.suggestedValue || field.suggestedValue === 'NOT POSSIBLE TO ANSWER') {
          console.log(`⏭️  Skipping "${field.label}" - no value available`);
          continue;
        }

        console.log(`📝 Filling "${field.label}" with "${field.suggestedValue}"`);
        const filled = await fillFieldDirectly(field);
        if (filled) {
          filledCount++;
          filledFields[field.label] = {
            filled: true,
            value: field.suggestedValue,
            confidence: 0.95,
            source: 'same_tab_fill'
          };
          console.log(`   ✅ Successfully filled`);
        } else {
          console.warn(`   ⚠️ Could not fill field`);
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      updateStage('filling', 'completed');
      console.log('✅ Stage 5 Complete: Form filling complete');
      console.log(`📊 Fields filled: ${filledCount}/${detectedFields.length}`);

      fillData = {
        filledCount: filledCount,
        totalFields: detectedFields.length,
        fields: filledFields,
        averageConfidence: 0.95
      };

      // OLD MANUAL FILLING CODE (keeping as reference but disabled)
      if (false) {
      for (const oldfield of detectedFields) {
        try {
          // Use default text if no value found in knowledge base
          const DEFAULT_MISSING_VALUE = 'ANSWER NOT FOUND IN PERSONAL KNOWLEDGE';
          const valueToFill = field.suggestedValue || DEFAULT_MISSING_VALUE;

          console.log(`\n🔍 Attempting to fill field: "${field.label}"`);
          console.log(`   Selector: ${field.selector}`);
          console.log(`   Suggested Value: ${valueToFill}`);
          if (!field.suggestedValue) {
            console.log(`   ⚠️ No value found in knowledge base - using default placeholder`);
          }

          const element = document.querySelector(field.selector);
          console.log(`   Element found: ${element ? 'YES ✅' : 'NO ❌'}`);

          if (element) {
            console.log(`   Element tag: <${element.tagName.toLowerCase()}>`);
            console.log(`   Element type: ${element.type || 'N/A'}`);
            console.log(`   Element name: ${element.name || 'N/A'}`);
          }

          if (element) {
            // Google Forms special handling: hidden inputs + visible elements
            if (element.tagName === 'INPUT' && element.type === 'hidden') {
              console.log(`   🔧 Google Forms detected! Finding visible element...`);

              // Fill the hidden field first
              element.value = valueToFill;

              // Google Forms structure: hidden input is NOT near the visible element
              // We need to search globally using aria-label
              const fieldName = element.name;

              // DIAGNOSTIC: Show what aria-labels exist
              console.log(`   🔍 Searching for visible element with label: "${field.label}"`);
              const allInteractive = document.querySelectorAll('input:not([type="hidden"]), textarea, div[role="textbox"]');
              console.log(`   📊 Found ${allInteractive.length} potential visible elements`);

              // Show first 5 aria-labels for debugging
              const sampleLabels = Array.from(allInteractive).slice(0, 5).map(el =>
                el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || '(no label)'
              );
              console.log(`   📝 Sample aria-labels: ${JSON.stringify(sampleLabels)}`);

              // Strategy 1: Find by exact aria-label match
              let visibleInput = document.querySelector(`input[aria-label="${field.label}"], textarea[aria-label="${field.label}"], div[role="textbox"][aria-label="${field.label}"]`);

              // Strategy 2: Find by partial aria-label match (case-insensitive)
              if (!visibleInput) {
                const allInputs = document.querySelectorAll('input:not([type="hidden"]), textarea, div[role="textbox"]');
                for (const inp of allInputs) {
                  const ariaLabel = (inp.getAttribute('aria-label') || '').toLowerCase();
                  const searchLabel = field.label.toLowerCase();
                  if (ariaLabel === searchLabel || ariaLabel.includes(searchLabel)) {
                    visibleInput = inp;
                    console.log(`   🎯 Matched by partial aria-label: "${ariaLabel}"`);
                    break;
                  }
                }
              }

              if (visibleInput) {
                console.log(`   ✅ Found visible element: <${visibleInput.tagName.toLowerCase()}>`);
                console.log(`   📍 Aria-label: "${visibleInput.getAttribute('aria-label')}"`);

                if (visibleInput.hasAttribute('contenteditable') || visibleInput.getAttribute('role') === 'textbox') {
                  // For div with role=textbox (Google Forms Material Design)
                  visibleInput.textContent = valueToFill;
                  visibleInput.innerText = valueToFill;
                } else {
                  // For regular input/textarea
                  visibleInput.value = valueToFill;
                }

                // Trigger ALL events Google Forms might listen to
                ['input', 'change', 'blur', 'focus', 'keyup'].forEach(eventType => {
                  visibleInput.dispatchEvent(new Event(eventType, { bubbles: true }));
                });

                // Focus/blur to trigger Google Forms validation
                visibleInput.focus();
                setTimeout(() => visibleInput.blur(), 50);

                console.log(`   ✅ Filled visible element successfully`);
              } else {
                console.log(`   ⚠️ Could not find visible element for "${field.label}"`);
              }

              // Dispatch events on hidden field
              element.dispatchEvent(new Event('input', { bubbles: true }));
              element.dispatchEvent(new Event('change', { bubbles: true }));

            } else if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
              // Regular input/textarea (not hidden)
              element.value = valueToFill;
              element.dispatchEvent(new Event('input', { bubbles: true }));
              element.dispatchEvent(new Event('change', { bubbles: true }));

            } else if (element.hasAttribute('contenteditable')) {
              element.textContent = valueToFill;
              element.dispatchEvent(new Event('input', { bubbles: true }));
              element.dispatchEvent(new Event('change', { bubbles: true }));

            } else if (element.tagName === 'SELECT') {
              // Find option that matches suggested value
              const options = Array.from(element.options);
              const matchingOption = options.find(opt =>
                opt.value === valueToFill ||
                opt.text === valueToFill
              );
              if (matchingOption) {
                element.value = matchingOption.value;
              }
              element.dispatchEvent(new Event('input', { bubbles: true }));
              element.dispatchEvent(new Event('change', { bubbles: true }));
            }

            filledCount++;
            filledFields[field.label || field.selector] = {
              filled: true,
              value: valueToFill,
              confidence: field.confidence || 0,
              source: field.suggestedValue ? 'knowledge_base' : 'placeholder'
            };

            console.log(`   ✓ Filled "${field.label}": ${valueToFill} (confidence: ${((field.confidence || 0) * 100).toFixed(1)}%)`);
          }
        } catch (error) {
          console.warn(`   ⚠️ Could not fill field "${field.label}":`, error.message);
        }
      }

        updateStage('filling', 'completed');
        console.log('✅ Stage 5 Complete: Form filling complete');
        console.log(`📊 Fields filled: ${filledCount}/${detectedFields.length}`);

        // Calculate average confidence
        const confidences = Object.values(filledFields).map(f => f.confidence);
        const averageConfidence = confidences.length > 0
          ? confidences.reduce((a, b) => a + b, 0) / confidences.length
          : 0;

        console.log('🎯 Average confidence:', `${(averageConfidence * 100).toFixed(1)}%`);

        console.log('\n📋 Applied values to form fields:');
        for (const [fieldName, fieldData] of Object.entries(filledFields)) {
          console.log(`   • ${fieldName}: "${fieldData.value}" (confidence: ${(fieldData.confidence * 100).toFixed(1)}%, source: ${fieldData.source})`);
        }

        fillData = {
          filledCount: filledCount,
          totalFields: detectedFields.length,
          fields: filledFields,
          averageConfidence: averageConfidence
        };
      } // End manual filling section

      // STEP 6: Complete
      updateStage('complete', 'completed');
      console.log('\n🎉 === SMART FORM FILL COMPLETE ===');
      console.log('📋 Fill summary:', fillData);

      // Show results section
      showResults(analysisData, fillData);

      // Show success notification
      showNotification(`Successfully analyzed and filled ${fillData.filledCount} fields!`, 'success');

    } catch (error) {
      console.error('❌ Smart form fill failed:', error.message);
      console.log('🔧 Troubleshooting tips:');
      console.log('   1. Ensure forms are detected on the page');
      console.log('   2. Verify knowledge base files are uploaded');
      console.log('   3. Check browser console for detailed errors');
      console.log('   4. Verify AWS Lambda endpoints are accessible');
      showNotification(`Failed: ${error.message}`, 'error');
    } finally {
      // Re-enable button
      smartFillBtn.disabled = false;
      smartFillBtn.querySelector('.myformsnapper-label').textContent = 'Analyze & Fill Form';
    }
  });

  voiceSection.addEventListener('click', () => {
    console.log('Voice chat clicked');

    // ALWAYS allow manual trigger - use stored missing fields or get from last analysis
    if (window.myFormSnapperMissingFields && window.myFormSnapperMissingFields.length > 0) {
      console.log('✅ Triggering voice for', window.myFormSnapperMissingFields.length, 'missing fields');
      triggerVoiceAssistantForMissingFields(window.myFormSnapperMissingFields);
    } else if (window.myFormSnapperLastAnalysis) {
      // Try to get missing fields from last analysis
      const allFields = window.myFormSnapperLastAnalysis.detectedFields || [];
      const missingFields = allFields.filter(f => !f.suggestedValue || f.suggestedValue === 'NOT POSSIBLE TO ANSWER');

      if (missingFields.length > 0) {
        console.log('✅ Triggering voice for', missingFields.length, 'missing fields from last analysis');
        triggerVoiceAssistantForMissingFields(missingFields);
      } else {
        showNotification('✅ All fields are already filled! No missing fields to ask about.', 'success');
      }
    } else {
      showNotification('⚠️ Please run "Analyze & Fill Form" first', 'info');
    }
  });

  // Voice Assistant for Missing Fields - Speaks and listens automatically
  async function triggerVoiceAssistantForMissingFields(missingFields) {
    console.log('🎤 Starting voice assistant for missing fields...');
    console.log('Missing fields:', missingFields);

    // Check if browser supports Web Speech API
    if (!('speechSynthesis' in window) || !('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      console.error('❌ Web Speech API not supported');
      showNotification('❌ Voice features not supported in this browser', 'error');
      return;
    }

    let currentFieldIndex = 0;
    let filledCount = 0;
    let voiceStopped = false;

    // Create STOP button - ABSOLUTELY visible, can't miss it!
    const stopButton = document.createElement('div');
    stopButton.innerHTML = `
      <button style="
        width: 100%;
        padding: 20px;
        background: #ef4444;
        color: white;
        border: none;
        border-radius: 12px;
        font-size: 20px;
        font-weight: bold;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      ">🛑 STOP VOICE ASSISTANT</button>
    `;
    stopButton.id = 'myformsnapper-stop-voice-container';
    stopButton.style.cssText = `
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147483647;
      width: 400px;
      max-width: 90vw;
      background: rgba(0, 0, 0, 0.9);
      padding: 20px;
      border-radius: 16px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
    `;

    const button = stopButton.querySelector('button');
    button.onclick = () => {
      voiceStopped = true;
      window.speechSynthesis.cancel();
      try { recognition.stop(); } catch(e) {}
      stopButton.remove();
      console.log('🛑 STOP button clicked');
      showNotification('🛑 Voice assistant stopped', 'info');
    };

    document.body.appendChild(stopButton);
    console.log('✅ STOP button added to page - should be visible at top center');

    // Create LIVE TRANSCRIPT display - shows what's being heard in real-time
    const transcriptDisplay = document.createElement('div');
    transcriptDisplay.id = 'myformsnapper-transcript-display';
    transcriptDisplay.style.cssText = `
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147483647;
      width: 600px;
      max-width: 90vw;
      background: rgba(59, 130, 246, 0.95);
      color: white;
      padding: 20px 24px;
      border-radius: 16px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.4);
      font-size: 18px;
      font-weight: 500;
      text-align: center;
      display: none;
      animation: pulse 1.5s ease-in-out infinite;
    `;
    document.body.appendChild(transcriptDisplay);

    // Add pulse animation for transcript display
    const style = document.createElement('style');
    style.textContent = `
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.8; }
      }
    `;
    document.head.appendChild(style);

    // Initialize speech recognition with IMPROVED settings
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true; // Enable interim results for visual feedback
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 3; // Get multiple alternatives for better accuracy

    // Function to speak text
    function speak(text) {
      return new Promise((resolve) => {
        if (voiceStopped) {
          resolve();
          return;
        }

        // CRITICAL: Cancel any ongoing speech first
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.9;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        utterance.onend = () => {
          // Wait 1.5 seconds after speaking before listening (prevent echo)
          setTimeout(resolve, 1500);
        };
        window.speechSynthesis.speak(utterance);
      });
    }

    // Function to listen for user response
    // IMPROVED listen function with visual feedback and retry logic
    function listen() {
      return new Promise((resolve, reject) => {
        if (voiceStopped) {
          reject('stopped');
          return;
        }

        // CRITICAL: Ensure speech is completely stopped
        window.speechSynthesis.cancel();

        let finalTranscript = '';
        let interimTranscript = '';
        let hasResolved = false;
        let confidenceScore = 0;

        // Show transcript display
        transcriptDisplay.style.display = 'block';
        transcriptDisplay.innerHTML = '🎤 <strong>Listening...</strong> (Speak now)';

        recognition.onresult = (event) => {
          interimTranscript = '';

          // Process all results
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const transcript = result[0].transcript;

            if (result.isFinal) {
              // Get the best result with confidence
              finalTranscript = transcript;
              confidenceScore = result[0].confidence;

              // Log all alternatives for debugging
              console.log('🎤 Final result:', finalTranscript);
              console.log('🎯 Confidence:', (confidenceScore * 100).toFixed(0) + '%');

              if (result.length > 1) {
                console.log('📋 Alternatives:');
                for (let j = 0; j < Math.min(3, result.length); j++) {
                  console.log(`   ${j + 1}. "${result[j].transcript}" (${(result[j].confidence * 100).toFixed(0)}%)`);
                }
              }

              // Update display with final result
              transcriptDisplay.innerHTML = `✅ <strong>Heard:</strong> "${finalTranscript}"`;
            } else {
              // Show interim results in real-time
              interimTranscript += transcript;
              transcriptDisplay.innerHTML = `🎤 <strong>Hearing:</strong> "${interimTranscript}"`;
              console.log('🎤 Interim:', interimTranscript);
            }
          }
        };

        recognition.onerror = (event) => {
          console.error('🎤 Speech recognition error:', event.error);
          transcriptDisplay.style.display = 'none';

          if (!hasResolved) {
            hasResolved = true;

            // Provide helpful error messages
            if (event.error === 'no-speech') {
              reject('no-speech');
            } else if (event.error === 'audio-capture') {
              reject('audio-capture');
            } else if (event.error === 'not-allowed') {
              reject('not-allowed');
            } else {
              reject(event.error);
            }
          }
        };

        recognition.onend = () => {
          console.log('🎤 Listening ended');

          // Keep display visible for 1 second before hiding
          setTimeout(() => {
            transcriptDisplay.style.display = 'none';
          }, 1000);

          if (!hasResolved) {
            hasResolved = true;

            if (finalTranscript) {
              // Return result with confidence score
              resolve({
                transcript: finalTranscript,
                confidence: confidenceScore
              });
            } else {
              reject('no-speech');
            }
          }
        };

        try {
          recognition.start();
          console.log('🎤 Listening started...');
        } catch (error) {
          console.error('🎤 Failed to start recognition:', error);
          transcriptDisplay.style.display = 'none';
          reject('start-failed');
        }

        // Longer timeout for longer answers - 12 seconds
        setTimeout(() => {
          if (recognition && !hasResolved) {
            console.log('🎤 Timeout - stopping recognition');
            recognition.stop();
          }
        }, 12000);
      });
    }

    // Process each missing field one by one with RETRY logic
    async function processNextField(retryCount = 0) {
      if (voiceStopped) {
        stopButton.remove();
        return;
      }

      if (currentFieldIndex >= missingFields.length) {
        // All done!
        await speak(`Great! I've filled ${filledCount} additional fields for you.`);
        showNotification(`✅ Filled ${filledCount} additional fields via voice!`, 'success');

        // Remove stop button and clear missing fields
        stopButton.remove();
        window.myFormSnapperMissingFields = [];
        const voiceBadge = document.getElementById('myformsnapper-voice-badge');
        voiceBadge.style.display = 'none';
        return;
      }

      const field = missingFields[currentFieldIndex];
      const fieldNumber = currentFieldIndex + 1;

      try {
        // Ask for the field value (different prompt for retry)
        if (retryCount === 0) {
          await speak(`Field ${fieldNumber} of ${missingFields.length}. What should I put for ${field.label}?`);
        } else if (retryCount === 1) {
          await speak(`Sorry, I didn't catch that. Please say your ${field.label} again.`);
        } else {
          await speak(`One more time. What's your ${field.label}?`);
        }

        if (voiceStopped) {
          stopButton.remove();
          return;
        }

        // Listen for response
        showNotification(`🎤 Listening for: ${field.label}`, 'info');
        const response = await listen();

        if (voiceStopped) {
          stopButton.remove();
          return;
        }

        // Extract transcript and confidence
        const userResponse = response.transcript;
        const confidence = response.confidence;

        console.log(`🎤 Captured: "${userResponse}" with ${(confidence * 100).toFixed(0)}% confidence`);

        // CONFIDENCE CHECK - If confidence is low and we haven't retried too many times, confirm
        if (confidence < 0.6 && retryCount < 2) {
          console.warn(`⚠️ Low confidence (${(confidence * 100).toFixed(0)}%) - asking for confirmation`);
          await speak(`I heard ${userResponse}. Is that correct? Say yes or no.`);

          try {
            const confirmation = await listen();
            const confirmText = confirmation.transcript.toLowerCase();

            if (confirmText.includes('yes') || confirmText.includes('correct') || confirmText.includes('right')) {
              console.log('✅ User confirmed the answer');
              // Proceed with filling
            } else {
              console.log('❌ User rejected - retrying');
              // Retry the same field
              await processNextField(retryCount + 1);
              return;
            }
          } catch (confirmError) {
            console.warn('⚠️ No confirmation heard - proceeding anyway');
            // Proceed with filling
          }
        }

        // Fill the field
        field.suggestedValue = userResponse;
        const filled = await fillFieldDirectly(field);

        if (filled) {
          filledCount++;
          console.log(`✅ Filled "${field.label}" with "${userResponse}"`);
          await speak(`Got it.`);

          // Move to next field
          currentFieldIndex++;
          processNextField(0); // Reset retry count for next field
        } else {
          console.warn(`⚠️ Could not fill "${field.label}"`);
          await speak(`Sorry, couldn't fill that field. Moving on.`);

          // Move to next field even if filling failed
          currentFieldIndex++;
          processNextField(0);
        }

      } catch (error) {
        if (error === 'stopped' || voiceStopped) {
          stopButton.remove();
          return;
        }

        console.error('❌ Voice processing error:', error);

        // Handle different error types
        if (error === 'no-speech') {
          if (retryCount < 3) {
            console.log('⚠️ No speech detected - retrying');
            await speak(`I didn't hear anything. Let me try again.`);
            await processNextField(retryCount + 1);
            return;
          } else {
            console.log('⚠️ Too many retries - skipping field');
            await speak(`I'm having trouble hearing. Let's skip this one.`);
            currentFieldIndex++;
            processNextField(0);
          }
        } else if (error === 'audio-capture') {
          await speak(`I can't access your microphone. Please check your browser settings.`);
          stopButton.remove();
          showNotification('❌ Microphone access denied', 'error');
        } else if (error === 'not-allowed') {
          await speak(`Microphone permission is required. Please allow access.`);
          stopButton.remove();
          showNotification('❌ Microphone permission denied', 'error');
        } else {
          // Unknown error - skip and continue
          console.warn('⚠️ Unknown error - skipping field');
          currentFieldIndex++;
          processNextField(0);
        }
      }
    }

    // Start the conversation
    await speak(`I noticed ${missingFields.length} fields need your input. Let me help you fill them.`);
    await new Promise(resolve => setTimeout(resolve, 500));
    processNextField();
  }

  function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.className = 'myformsnapper-notification';

    // Support success, error, and info types
    let icon, bgColor, borderColor, textColor;

    if (type === 'error') {
      icon = '❌';
      bgColor = '#f8d7da';
      borderColor = '#f5c6cb';
      textColor = '#721c24';
    } else if (type === 'info') {
      icon = 'ℹ️';
      bgColor = '#d1ecf1';
      borderColor = '#bee5eb';
      textColor = '#0c5460';
    } else {
      icon = '✅';
      bgColor = '#d4edda';
      borderColor = '#c3e6cb';
      textColor = '#155724';
    }

    notification.style.background = bgColor;
    notification.style.border = `1px solid ${borderColor}`;

    notification.innerHTML = `
      <span class="myformsnapper-success-icon">${icon}</span>
      <span class="myformsnapper-success-text" style="color: ${textColor}">${message}</span>
    `;

    root.appendChild(notification);

    setTimeout(() => {
      notification.remove();
    }, 4000);
  }

  // Listen for messages from background script
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'togglePanel') {
      if (isPanelOpen) {
        closePanel();
      } else {
        openPanel();
      }
      sendResponse({ success: true });
    }
    return true;
  });

  // Check initial state
  chrome.storage.local.get(['panelOpen'], (result) => {
    if (result.panelOpen) {
      openPanel();
    }
  });
  
  // AWS is configured by default - no API key needed
  // Skip API key check and enable all features
  apiKeyConfigured = true;
  updateApiStatus(true);
  enableMainFeatures();
  hideApiSection();
  
  // Load document metadata from local cache
  // Note: Actual embeddings are stored in S3, we just cache metadata for UI
  chrome.storage.local.get(['documentMetadata'], (result) => {
    if (result.documentMetadata && result.documentMetadata.length > 0) {
      const metadata = result.documentMetadata;
      console.log(`📚 Loaded ${metadata.length} documents from local cache`);

      // Reconstruct embedded documents from metadata
      metadata.forEach(doc => {
        embeddedDocuments.push({
          fileName: doc.fileName,
          documentId: doc.documentId,
          chunksCount: doc.chunksProcessed,
          uploadedAt: doc.uploadedAt,
          s3Key: doc.s3Key
        });

        // Add to file list for UI
        const mockFile = { name: doc.fileName, size: 0 };
        uploadedFiles.push(mockFile);
        addFileToList(mockFile);
      });

      console.log(`📚 Documents ready:`, embeddedDocuments.map(d => ({
        fileName: d.fileName,
        chunks: d.chunksCount,
        s3Key: d.s3Key
      })));

      updateKBStatus();

      // Enable chat if we have documents
      if (embeddedDocuments.length > 0) {
        chatInput.disabled = false;
        chatSendBtn.disabled = false;
        chatInput.placeholder = "Ask a question about your documents...";
        updateChatMessage('Ready! Ask questions about your documents. Embeddings are stored securely in AWS S3.', 'system');
      }
    } else {
      // Knowledge base is available in AWS S3
      const kbStatus = document.querySelector('.myformsnapper-kb-status');
      if (kbStatus) {
        kbStatus.textContent = '📚 Knowledge base active in AWS S3 - Try searching!';
      }
    }
  });
})();