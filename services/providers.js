// ============================================
// AI Provider Service
// Routes a generation request to the correct AI provider
// based on req.body.provider, using topic + category to
// build the prompt.
// ============================================

/**
 * Build a consistent prompt from topic + category.
 * Asks the model to respond with a strict JSON array of 4 objects so every
 * provider returns the same [{ title, content, conclusion }, ...] shape.
 */
// ============================================
// AI Provider Service - COMPLETE IMPROVED VERSION
// All providers working with robust parsing
// ============================================


function buildPrompt(topic, category) {
  return (
    `Generate exactly 4 distinct pieces of content about "${topic}" in the "${category}" category.\n\n` +
    `Return ONLY a valid JSON array with exactly 4 objects. Each object MUST have these exact fields:\n` +
    `- "title": engaging title (max 150 chars)\n` +
    `- "content": 300+ words of detailed content with multiple paragraphs\n` +
    `- "conclusion": concluding paragraph\n\n` +
    `IMPORTANT: Return ONLY valid JSON array format, nothing else:\n` +
    `[\n` +
    `{"title":"Title 1", "content":"Content here...", "conclusion":"Conclusion here..."},\n` +
    `{"title":"Title 2", "content":"Content here...", "conclusion":"Conclusion here..."},\n` +
    `{"title":"Title 3", "content":"Content here...", "conclusion":"Conclusion here..."},\n` +
    `{"title":"Title 4", "content":"Content here...", "conclusion":"Conclusion here..."}\n` +
    `]`
  );
}

/**
 * Main entry point — routes to the correct provider handler.
 */
async function generateContent({ topic, category, provider }) {
  const key = String(provider).toLowerCase().trim();
  const handler = PROVIDER_HANDLERS[key];

  if (!handler) {
    const supported = Object.keys(PROVIDER_HANDLERS).join(', ');
    throw new Error(`Unsupported provider: "${provider}". Supported: ${supported}`);
  }

  const prompt = buildPrompt(topic, category);
  const rawResult = await handler(prompt);
  const parsed = parseStructuredResponse(rawResult);
  
  // CRITICAL: Ensure we always return exactly 4 items (or close to it)
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Failed to parse any content from provider response');
  }
  
  // If we got less than 4, log warning but continue
  if (parsed.length < 4) {
    console.warn(`⚠️ Got ${parsed.length} items instead of 4`);
  }
  
  return parsed;
}

/**
 * IMPROVED: Parse provider response with 4 robust strategies
 */
function parseStructuredResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    console.log("❌ No raw text received");
    return [];
  }

  const text = rawText.trim();
  console.log("\n=== PARSING RESPONSE ===");
  console.log("📝 Response length:", text.length, "chars");
  console.log("📝 First 250 chars:", text.substring(0, 250));

  // ===== ATTEMPT 1: Direct JSON.parse on full text =====
  console.log("🔍 Attempt 1: Direct JSON parse...");
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed) && parsed.length > 0) {
      console.log("✅ SUCCESS: Direct JSON parse returned", parsed.length, "items");
      return parsed.map(normalizeItem);
    }
  } catch (e) {
    console.error("  ❌ Direct parse failed:", e.message.substring(0, 50));
  }

  // ===== ATTEMPT 2: Strip code fences and retry =====
  console.log("🔍 Attempt 2: Remove code fences...");
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const unfenced = fenced ? fenced[1].trim() : text;
  
  if (fenced) {
    console.log("  Found code fence, extracting content");
  }
  
  try {
    const parsed = JSON.parse(unfenced);
    if (Array.isArray(parsed) && parsed.length > 0) {
      console.log("✅ SUCCESS: Parse after removing fences returned", parsed.length, "items");
      return parsed.map(normalizeItem);
    }
  } catch (e) {
    console.error("  ❌ Parse after removing fences failed:", e.message.substring(0, 50));
  }

  // ===== ATTEMPT 3: Extract JSON array with bracket matching =====
  console.log("🔍 Attempt 3: Extract JSON with bracket matching...");
  
  let jsonStart = unfenced.indexOf('[');
  if (jsonStart >= 0) {
    console.log("  Found [ at position", jsonStart);
    let bracketCount = 0;
    let jsonEnd = -1;
    
    // Find matching ]
    for (let i = jsonStart; i < unfenced.length; i++) {
      if (unfenced[i] === '[') bracketCount++;
      if (unfenced[i] === ']') {
        bracketCount--;
        if (bracketCount === 0) {
          jsonEnd = i;
          break;
        }
      }
    }
    
    if (jsonEnd > jsonStart) {
      const jsonStr = unfenced.substring(jsonStart, jsonEnd + 1);
      console.log("  Extracted JSON from", jsonStart, "to", jsonEnd, "length:", jsonStr.length);
      
      try {
        const parsed = JSON.parse(jsonStr);
        if (Array.isArray(parsed) && parsed.length > 0) {
          console.log("✅ SUCCESS: Bracket extraction returned", parsed.length, "items");
          return parsed.map(normalizeItem);
        }
      } catch (e) {
        console.error("  ❌ Parse extracted JSON failed:", e.message.substring(0, 50));
      }
    } else {
      console.log("  ❌ Could not find matching ]");
    }
  } else {
    console.log("  ❌ No [ found in response");
  }

  // ===== ATTEMPT 4: Extract individual objects if array extraction fails =====
  console.log("🔍 Attempt 4: Extract individual JSON objects...");
  const objectMatches = unfenced.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g);
  if (objectMatches && objectMatches.length >= 4) {
    console.log("  Found", objectMatches.length, "objects");
    const items = [];
    
    for (const objStr of objectMatches) {
      try {
        const obj = JSON.parse(objStr);
        if (obj.title || obj.content) {
          items.push(normalizeItem(obj));
        }
      } catch (e) {
        // Skip invalid objects
        continue;
      }
    }
    
    if (items.length >= 4) {
      console.log("✅ SUCCESS: Object extraction returned", items.length, "items");
      return items.slice(0, 4);
    }
  }

  // ===== ATTEMPT 5: Markdown extraction (IMPROVED) =====
  console.log("🔍 Attempt 5: Markdown extraction...");
  const items = extractItemsFromMarkdown(unfenced);
  if (items.length > 0) {
    console.log("✅ SUCCESS: Markdown extraction returned", items.length, "items");
    return items;
  }

  console.error("❌ ALL parsing attempts failed!");
  return [];
}

/**
 * Normalize a single item to { title, content, conclusion }
 */
function normalizeItem(item) {
  if (!item) return { title: '', content: '', conclusion: '' };
  
  return {
    title: String(item?.title ?? '').trim().substring(0, 200),
    content: String(item?.content ?? '').trim(),
    conclusion: String(item?.conclusion ?? '').trim()
  };
}

/**
 * IMPROVED: Extract items from markdown text
 * Handles multiple formats with intelligent fallbacks
 */
function extractItemsFromMarkdown(text) {
  let chunks = [];
  console.log("  Starting markdown extraction...");

  // STRATEGY 1: Split by numbered headers (1. / 1))
  console.log("    Strategy 1: Numbered sections...");
  const numberedSplit = text.split(/\n(?=\d+[\.\)]\s+)/);
  if (numberedSplit.length >= 4) {
    chunks = numberedSplit.map(c => c.trim()).filter(Boolean);
    console.log("    ✓ Found", chunks.length, "numbered sections");
  }

  // STRATEGY 2: Split by markdown headers (## or ###)
  if (chunks.length < 4) {
    console.log("    Strategy 2: Markdown headers...");
    const headerSplit = text.split(/\n(?=#{2,3}\s+)/);
    if (headerSplit.length >= 4) {
      chunks = headerSplit.map(c => c.trim()).filter(Boolean);
      console.log("    ✓ Found", chunks.length, "header sections");
    }
  }

  // STRATEGY 3: Split by --- dividers
  if (chunks.length < 4) {
    console.log("    Strategy 3: Dash dividers...");
    const dashSplit = text.split(/\n---+\n/);
    if (dashSplit.length >= 4) {
      chunks = dashSplit.map(c => c.trim()).filter(Boolean);
      console.log("    ✓ Found", chunks.length, "dash sections");
    }
  }

  // STRATEGY 4: Split by paragraph breaks
  if (chunks.length < 4) {
    console.log("    Strategy 4: Paragraph breaks...");
    const paraSplit = text.split(/\n\n+/);
    if (paraSplit.length >= 4) {
      chunks = [];
      let currentChunk = [];
      
      for (const para of paraSplit) {
        if (para.trim()) {
          currentChunk.push(para.trim());
          if (currentChunk.length >= 3 && chunks.length < 3) {
            chunks.push(currentChunk.join('\n\n'));
            currentChunk = [];
          }
        }
      }
      
      if (currentChunk.length > 0) {
        chunks.push(currentChunk.join('\n\n'));
      }
      
      console.log("    ✓ Found", chunks.length, "paragraph groups");
    }
  }

  // STRATEGY 5: Split by sentences
  if (chunks.length < 4) {
    console.log("    Strategy 5: Sentence splitting...");
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    
    if (sentences.length >= 12) {
      chunks = [];
      const itemsCount = Math.min(4, Math.ceil(sentences.length / 3));
      
      for (let i = 0; i < itemsCount; i++) {
        const start = i * 3;
        const end = Math.min(start + 3, sentences.length);
        const chunk = sentences.slice(start, end).join('').trim();
        if (chunk.length > 50) {
          chunks.push(chunk);
        }
      }
      
      console.log("    ✓ Split into", chunks.length, "sentence chunks");
    }
  }

  // FALLBACK: Treat entire text as one chunk
  if (chunks.length === 0) {
    console.log("    ⚠️ Treating entire text as single chunk");
    chunks = [text];
  }

  // Extract title/content/conclusion from each chunk
  const result = chunks
    .map((chunk, idx) => {
      const item = extractSingleFromMarkdown(chunk, idx + 1);
      if (!item.title) item.title = `Item ${idx + 1}`;
      if (!item.content && chunk.length > 100) {
        item.content = chunk.substring(0, 300);
      }
      return item;
    })
    .filter(item => item.title && item.content);
  
  return result;
}

/**
 * Extract title, content, conclusion from a single markdown chunk
 */
function extractSingleFromMarkdown(text, itemNumber = 1) {
  let title = '';
  let content = text;
  let conclusion = '';

  // Format 1: "1. Title here" or "1) Title here"
  const numberedMatch = text.match(/^\d+[\.\)]\s*(.+?)(?:\n|$)/);
  if (numberedMatch) {
    title = numberedMatch[1].trim();
    content = text.replace(numberedMatch[0], '').trim();
  }

  // Format 2: "## Title" or "### Title"
  if (!title) {
    const headerMatch = text.match(/^#{2,3}\s+(.+?)(?:\n|$)/);
    if (headerMatch) {
      title = headerMatch[1].replace(/\*\*/g, '').trim();
      content = text.replace(headerMatch[0], '').trim();
    }
  }

  // Format 3: "**Title:** ..." or "Title:"
  if (!title) {
    const boldMatch = text.match(/^\*{2}?([^*:]+)\*{2}?:?\s*/);
    if (boldMatch) {
      title = boldMatch[1].trim();
      content = text.replace(boldMatch[0], '').trim();
    }
  }

  // Extract conclusion from end
  const conclusionMatch = content.match(/(?:\*\*)?Conclusion(?:\*\*)?\s*:?\s*([\s\S]+?)$/i);
  if (conclusionMatch) {
    conclusion = conclusionMatch[1].trim();
    content = content.slice(0, conclusionMatch.index).trim();
  }

  // If still no title, use first sentence
  if (!title && content.length > 20) {
    const firstSentence = content.match(/^[^.!?]{20,100}[.!?]/);
    if (firstSentence) {
      title = firstSentence[0].replace(/\*\*/g, '').substring(0, 100);
      content = content.replace(firstSentence[0], '').trim();
    } else {
      title = `Item ${itemNumber}`;
    }
  }

  // Clean up content
  content = content
    .replace(/\*\*/g, '')
    .replace(/^[-*]\s+/gm, '')
    .trim();

  // Ensure conclusion exists
  if (!conclusion && content.length > 200) {
    const lastSentence = content.match(/[^.!?]+[.!?]+\s*$/);
    if (lastSentence) {
      conclusion = lastSentence[0].trim();
      content = content.slice(0, -lastSentence[0].length).trim();
    }
  }

  return {
    title: title || `Item ${itemNumber}`,
    content: content || '',
    conclusion: conclusion || ''
  };
}

// ─── Groq ────────────────────────────────────────────────────
async function callGroq(prompt) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY is not set in .env');

  console.log("\n🔄 Calling Groq API...");

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'llama-3.1-8b-instant',
      messages: [
        {
          role: 'system',
          content: 'You are a JSON content generator. Your response MUST be ONLY valid JSON array. No explanations, no markdown, no text. Response must start with [ and end with ].'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      max_tokens: 4096,
      temperature: 0.2
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || 'Groq API request failed');
  }

  let result = data.choices?.[0]?.message?.content?.trim() || '';
  
  console.log("📥 Groq response received, length:", result.length);
  
  // Clean up response - remove any text before [ or after ]
  const jsonStart = result.indexOf('[');
  if (jsonStart > 0) {
    console.log("  Removing", jsonStart, "chars before [");
    result = result.substring(jsonStart);
  }
  
  const jsonEnd = result.lastIndexOf(']');
  if (jsonEnd >= 0 && jsonEnd < result.length - 1) {
    console.log("  Removing", result.length - jsonEnd - 1, "chars after ]");
    result = result.substring(0, jsonEnd + 1);
  }
  
  return result;
}

// ─── Cohere ──────────────────────────────────────────────────
async function callCohere(prompt) {
  const apiKey = process.env.COHERE_API_KEY;
  if (!apiKey) throw new Error('COHERE_API_KEY is not set in .env');

  console.log("\n🔄 Calling Cohere API...");

  const response = await fetch('https://api.cohere.ai/v1/chat', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify({
      model: 'command-a-03-2025',
      preamble:
        'You are a JSON-only content generator. ' +
        'You MUST respond with ONLY a raw JSON array containing exactly 4 objects. ' +
        'Each object must have exactly these three keys: "title", "content", "conclusion". ' +
        'Do NOT include any text, explanation, markdown, or code fences. ' +
        'Response must be ONLY the JSON array - nothing else.',
      message: prompt,
      max_tokens: 4096,
      temperature: 0.2
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || data.error || 'Cohere API request failed');
  }

  const result = data.text?.trim() || 'No response from Cohere';
  console.log("📥 Cohere response received, length:", result.length);
  
  return result;
}

// ─── Cerebras ─────────────────────────────────────────────────
async function callCerebras(prompt) {
  const apiKey = process.env.CEREBRAS_API_KEY;
  if (!apiKey) throw new Error('CEREBRAS_API_KEY is not set in .env');

  console.log("\n🔄 Calling Cerebras API...");

  const response = await fetch('https://api.cerebras.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'gpt-oss-120b',
      messages: [
        {
          role: 'system',
          content: 'You are a JSON content generator. Respond with ONLY valid JSON array format. No explanations.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      max_completion_tokens: 4096,
      temperature: 0.2
    })
  });

  const data = await response.json();

  if (!response.ok) {
    const detail = data.error?.message || data.message || JSON.stringify(data);
    throw new Error(`Cerebras error: ${detail}`);
  }

  const result = data.choices?.[0]?.message?.content?.trim() || 'No response from Cerebras';
  console.log("📥 Cerebras response received, length:", result.length);
  
  return result;
}

// ─── Mistral ──────────────────────────────────────────────────
async function callMistral(prompt) {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error('MISTRAL_API_KEY is not set in .env');

  console.log("\n🔄 Calling Mistral API...");

  const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'mistral-large-latest',
      messages: [
        {
          role: 'system',
          content: 'You are a JSON content generator. You MUST respond with ONLY a valid JSON array. No text before or after. Start with [ and end with ].'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      max_tokens: 4096,
      temperature: 0.2
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || data.message || 'Mistral API request failed');
  }

  const result = data.choices?.[0]?.message?.content?.trim() || 'No response from Mistral';
  console.log("📥 Mistral response received, length:", result.length);
  
  return result;
}

// ─── Provider Handler Mapping ────────────────────────────────
const PROVIDER_HANDLERS = {
  groq: callGroq,
  grok: callGroq,
  cohere: callCohere,
  cerebras: callCerebras,
  mistral: callMistral
};

module.exports = { generateContent };