// src/components/ChatInterface.tsx
"use client";

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X, Send, Mic, MessageSquare } from 'lucide-react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { buildSessionConfig, REALTIME_MODEL } from '@/lib/realtime/session-config';
import type { RealtimeEvent } from '@/lib/realtime/types';
import { useWebLLM } from '@/hooks/useWebLLM';
import { ModelSelector } from './ModelSelector';
import { ModelLoadingProgress } from './ModelLoadingProgress';
import { AVAILABLE_MODELS, type ChatMode, type ChatBackend } from '@/lib/webllm/types';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
}

interface ChatInterfaceProps {
  onClose: () => void;
  /** 'ai-mode' is chrome-less and fills its parent; the hero positions it. */
  variant?: 'popup' | 'ai-mode';
  /** AI mode only: the on-screen keyboard is open, so room is short. */
  keyboardOpen?: boolean;
}

const suggestions = [
  'What are you building right now?',
  'Why do you love math?',
  'Tell me about your research',
  'What did you work on at Apple?',
  'What is Levrok Labs?',
  'How can I reach you?',
];

const markdownComponents: Components = {
  h1: (props) => <h1 className="text-lg font-bold mb-3 mt-2" {...props} />,
  h2: (props) => <h2 className="text-base font-bold mb-2 mt-3" {...props} />,
  h3: (props) => <h3 className="text-sm font-semibold mb-2 mt-2" {...props} />,
  ul: (props) => <ul className="list-disc list-inside space-y-1 mb-3 ml-2" {...props} />,
  ol: (props) => <ol className="list-decimal list-inside space-y-1 mb-3 ml-2" {...props} />,
  li: (props) => <li className="ml-2" {...props} />,
  p: (props) => <p className="mb-2 last:mb-0" {...props} />,
  strong: (props) => <strong className="font-semibold" {...props} />,
  em: (props) => <em className="italic" {...props} />,
  code: (props) => <code className="bg-black/20 px-1 py-0.5 rounded text-xs font-mono" {...props} />,
  pre: (props) => <pre className="bg-black/20 p-2 rounded mt-2 mb-2 text-xs font-mono overflow-x-auto" {...props} />,
  a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" className="text-blue-500 underline" />,
};

const aiMarkdownComponents: Components = {
  ...markdownComponents,
  ul: (props) => <ul className="mb-2 list-outside list-disc space-y-1.5 pl-4 last:mb-0" {...props} />,
  ol: (props) => <ol className="mb-2 list-outside list-decimal space-y-1.5 pl-5 last:mb-0" {...props} />,
  li: (props) => <li className="pl-0.5 [&>p]:mb-0" {...props} />,
  code: (props) => <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[13px]" {...props} />,
  pre: (props) => <pre className="my-2 overflow-x-auto rounded bg-white/10 p-2 font-mono text-xs" {...props} />,
  a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" className="text-white underline underline-offset-2" />,
};

// Height of the fade at the top of the AI-mode log; matches its mask and top padding
const LOG_FADE = 28;
const REPLY_TIMEOUT_MS = 20000;
// The static preview has no /api; on the real site a failure is just a hiccup.
const unreachableReply = () =>
  typeof window !== 'undefined' && window.location.hostname.endsWith('pabloleyva.io')
    ? "I can't reach my brain right now. Try again in a moment."
    : "I can't reach my brain from this preview — try [pabloleyva.io](https://pabloleyva.io).";

const quickReplies = [
  'Tell me about Pablo\'s experience',
  'What skills does Pablo have?',
  'Show me Pablo\'s projects',
  'What are Pablo\'s goals?',
  'Check Pablo\'s schedule',
];

const API_URL = "/api";

const ChatInterface: React.FC<ChatInterfaceProps> = ({ onClose, variant = 'popup', keyboardOpen = false }) => {
  const isAiMode = variant === 'ai-mode';
  const reduceMotion = useReducedMotion();
  const logRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const turnRef = useRef<string | undefined>(undefined);
  const followRef = useRef(true);
  const scrollTargetRef = useRef(-1);
  const [connectionFailed, setConnectionFailed] = useState(false);
  // ============ STATE ============
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      text: 'Hey, I am an AI Agent from Levrok Labs. Please enter \\help for usage tips',
      sender: 'bot',
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [userColor, setUserColor] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('chatUserColor') || 'brown';
    }
    return 'brown';
  });

  // ============ BACKEND SELECTION ============
  const [chatMode, setChatMode] = useState<ChatMode>('text');
  const [chatBackend, setChatBackend] = useState<ChatBackend>(() => {
    if (typeof window !== 'undefined') {
      const savedModelId = localStorage.getItem('selectedModelId');
      return savedModelId === 'gpt-4o' ? 'openai' : 'webllm';
    }
    return 'openai';
  });

  // ============ WEBLLM HOOK ============
  const {
    engineState,
    hardware,
    currentModelId,
    initialize: initializeWebLLM,
    switchModelTo,
    sendMessage: sendWebLLMMessage,
  } = useWebLLM();

  // ============ OPENAI WEBSOCKET (for voice mode & fallback) ============
  const wsRef = useRef<WebSocket | null>(null);
  const currentResponseIdRef = useRef<string | null>(null);

  // ============ WINDOW STATE ============
  const [windowSize, setWindowSize] = useState({ width: 80, height: 80 });
  const [windowPosition, setWindowPosition] = useState({ x: 10, y: 10 });
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [resizeStart, setResizeStart] = useState({ x: 0, y: 0, width: 0, height: 0 });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ============ OPENAI CONNECTION (for voice mode or cloud backend) ============
  const connectToOpenAI = useCallback(async () => {
    // If already connected or connecting, skip
    if (wsRef.current && wsRef.current.readyState <= 1) return;

    try {
      console.log("[Chat] Requesting ephemeral token...");
      const tokenRes = await fetch(`${API_URL}/realtime`, { method: "POST" });
      if (!tokenRes.ok) throw new Error("Failed to get session token");

      const data = await tokenRes.json();
      const secret = data.value;

      console.log("[Chat] Connecting to OpenAI Realtime...");
      const ws = new WebSocket(
        `wss://api.openai.com/v1/realtime?model=${REALTIME_MODEL}`,
        [
          "realtime",
          `openai-insecure-api-key.${secret}`,
        ]
      );
      wsRef.current = ws;

      ws.onopen = () => {
        console.log("[Chat] WebSocket connected");
        setConnectionFailed(false);
        // Always set to text mode settings for cloud text chat, override if voice is active
        const config = buildSessionConfig({ mode: chatMode === 'voice' ? 'voice' : 'text' });
        ws.send(JSON.stringify({
          type: 'session.update',
          session: config
        }));
      };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data) as RealtimeEvent;
          handleRealtimeEvent(data);
        } catch (err) {
          console.error("[Chat] Error parsing event:", err);
        }
      };

      ws.onclose = () => {
        console.log("[Chat] WebSocket closed");
        // Our own disconnect clears the ref first, so a match means the close was unexpected
        if (wsRef.current === ws) setConnectionFailed(true);
        wsRef.current = null;
      };

      ws.onerror = (err) => {
        console.error("[Chat] WebSocket error:", err);
        if (wsRef.current === ws) setConnectionFailed(true);
      };

    } catch (err) {
      console.error("[Chat] Connection failed:", err);
      setConnectionFailed(true);
    }
  }, [chatMode]);

  const disconnectFromOpenAI = useCallback(() => {
    if (wsRef.current) {
      console.log("[Chat] Disconnecting from OpenAI...");
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const handleRealtimeEvent = async (event: RealtimeEvent) => {
    switch (event.type) {
      case 'response.output_text.delta':
      case 'response.output_audio_transcript.delta': {
        const delta = event.delta || '';
        if (currentResponseIdRef.current) {
          // The reply after a tool call streams after an earlier response.done
          if (isAiMode) setIsTyping(true);
          setMessages(prev => prev.map(msg =>
            msg.id === currentResponseIdRef.current
              ? { ...msg, text: msg.text + delta }
              : msg
          ));
        }
        break;
      }

      case 'response.output_item.done': {
        const item = event.item;
        if (item?.type === 'function_call') {
          console.log("[Chat] Function call:", item.name, item.arguments);
          try {
            const res = await fetch(`${API_URL}/tools`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: item.call_id,
                name: item.name,
                argumentsJson: item.arguments
              })
            });

            const result = await res.json();
            console.log("[Chat] Tool result:", result);

            wsRef.current?.send(JSON.stringify({
              type: "conversation.item.create",
              item: {
                type: "function_call_output",
                call_id: item.call_id,
                output: JSON.stringify(result)
              }
            }));

            wsRef.current?.send(JSON.stringify({ type: "response.create" }));

          } catch (err) {
            console.error("[Chat] Tool execution failed:", err);
          }
        }
        break;
      }

      case 'response.done': {
        setIsTyping(false);
        break;
      }
    }
  };

  // ============ INITIALIZATION ============
  useEffect(() => {
    const init = async () => {
      if (!hardware) return;

      // Check for saved model preference
      const savedModelId = typeof window !== 'undefined'
        ? localStorage.getItem('selectedModelId')
        : null;

      // Default to GPT-4o if no saved preference, or if GPT-4o was previously selected
      if (!savedModelId || savedModelId === 'gpt-4o') {
        console.log('[Chat] Using GPT-4o cloud backend (default)');
        setChatBackend('openai');
        localStorage.setItem('selectedModelId', 'gpt-4o');
        return;
      }

      if (!hardware.webgpuSupported) {
        // No WebGPU - fall back to OpenAI for everything
        console.log('[Chat] WebGPU not supported, using OpenAI backend');
        setChatBackend('openai');
        localStorage.setItem('selectedModelId', 'gpt-4o');
        return;
      }

      // User explicitly chose a local model — load it
      console.log('[Chat] WebGPU supported, preloading saved model:', savedModelId);
      try {
        await initializeWebLLM(savedModelId);
      } catch (err) {
        console.error('[Chat] WebLLM init failed, falling back to OpenAI:', err);
        setChatBackend('openai');
        localStorage.setItem('selectedModelId', 'gpt-4o');
      }
    };

    init();
  }, [hardware, initializeWebLLM, connectToOpenAI]);

  // Manage WebSocket connection based on backend
  useEffect(() => {
    if (chatBackend === 'openai' || chatMode === 'voice') {
      connectToOpenAI();
    } else {
      disconnectFromOpenAI();
    }

    // Cleanup: close WebSocket when chat is closed (component unmounts)
    return () => {
      disconnectFromOpenAI();
    };
  }, [chatBackend, chatMode, connectToOpenAI, disconnectFromOpenAI]);

  // ============ HELPER FUNCTIONS ============
  useEffect(() => {
    if (!isAiMode) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAiMode]);

  // Puts the latest question at the top, then follows the reply until its first line gets there.
  // scrollIntoView would also scroll the hero and the page, so only the log is scrolled.
  const anchorLog = useCallback(() => {
    const log = logRef.current;
    const spacer = spacerRef.current;
    const questions = log?.querySelectorAll<HTMLElement>('[data-sender="user"]');
    const question = questions?.[questions.length - 1];
    if (!log || !spacer || !question) return;

    const questionTop = question.offsetTop - LOG_FADE;
    // Room below a short reply so the question can still reach the top
    spacer.style.height = `${Math.max(0, questionTop + log.clientHeight - spacer.offsetTop)}px`;

    const isNewTurn = question.dataset.id !== turnRef.current;
    if (isNewTurn) {
      turnRef.current = question.dataset.id;
      followRef.current = true;
      scrollTargetRef.current = -1;
    }
    const reply = question.nextElementSibling as HTMLElement | null;
    if (!followRef.current || !reply) return;

    const replyEnd = reply.offsetTop + reply.offsetHeight - log.clientHeight;
    const target = Math.max(0, Math.min(Math.max(questionTop, replyEnd), reply.offsetTop - LOG_FADE));
    // An unchanged target must not interrupt the smooth scroll of a new turn
    if (target === scrollTargetRef.current) return;
    scrollTargetRef.current = target;
    log.scrollTo({ top: target, behavior: isNewTurn && !reduceMotion ? 'smooth' : 'auto' });
  }, [reduceMotion]);

  useLayoutEffect(() => {
    if (isAiMode) anchorLog();
  }, [messages, isAiMode, anchorLog]);

  // Re-anchor when the keyboard or the follow-up chips resize the log
  const hasConversation = messages.length > 1;
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    let height = log.clientHeight;
    const observer = new ResizeObserver(() => {
      if (log.clientHeight === height) return;
      height = log.clientHeight;
      scrollTargetRef.current = -1;
      anchorLog();
    });
    observer.observe(log);
    return () => observer.disconnect();
  }, [hasConversation, anchorLog]);

  // AI mode on phones: the opening chips are stacked, so render only as many as fit whole
  const aiRootRef = useRef<HTMLDivElement>(null);
  const inputRowRef = useRef<HTMLDivElement>(null);
  const [fitCount, setFitCount] = useState<number | null>(null);
  useEffect(() => {
    const root = aiRootRef.current;
    const inputRow = inputRowRef.current;
    if (!isAiMode || hasConversation || !root || !inputRow) return;
    const phone = window.matchMedia('(max-width: 639px)');
    const measure = () => {
      if (!phone.matches) return setFitCount(null);
      // 48 = root gap (8) + the block's top margin (32) and padding (8); each chip takes 40 plus an 8 gap
      const available = root.clientHeight - inputRow.offsetHeight - 48;
      setFitCount(Math.max(0, Math.min(suggestions.length, Math.floor((available + 8) / 48))));
    };
    // Fires once on observe, which takes the first measurement
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(inputRow);
    phone.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      phone.removeEventListener('change', measure);
    };
  }, [isAiMode, hasConversation]);

  // AI mode: end a reply that cannot arrive instead of leaving the dots up
  const lastMessage = messages[messages.length - 1];
  const awaitingReply = isAiMode && hasConversation && lastMessage.sender === 'bot'
    && (lastMessage.text === '' || lastMessage.text === 'Connecting...');
  const pendingId = awaitingReply ? lastMessage.id : null;
  const usesCloud = chatBackend === 'openai' || chatMode === 'voice';
  const offline = usesCloud && connectionFailed;

  useEffect(() => {
    if (!isAiMode) return;
    // A local model can take much longer to produce its first token
    const stalled = pendingId !== null && usesCloud;
    if (!stalled && !(offline && isTyping)) return;

    const timer = setTimeout(() => {
      currentResponseIdRef.current = null;
      if (pendingId) {
        setMessages(prev => prev.map(msg => msg.id === pendingId ? { ...msg, text: unreachableReply() } : msg));
      }
      setIsTyping(false);
    }, offline ? 0 : REPLY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isAiMode, pendingId, isTyping, offline, usesCloud]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [inputText]);

  const colorMap: Record<string, string> = {
    'red': '#ef4444',
    'blue': '#3b82f6',
    'green': '#10b981',
    'yellow': '#f59e0b',
    'purple': '#8b5cf6',
    'pink': '#ec4899',
    'orange': '#f97316',
    'brown': '#8b4513',
    'white': '#ffffff',
    'black': '#000000',
    'gray': '#6b7280'
  };

  const isColorCommand = (text: string): string | null => {
    const lowerText = text.toLowerCase().trim();
    if (colorMap[lowerText]) return colorMap[lowerText];
    if (/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(lowerText)) return lowerText;
    const colorMatch = lowerText.match(/(?:set color to |change color to |use color |my color is |color: )(.+)/);
    if (colorMatch) {
      const colorName = colorMatch[1].trim();
      return colorMap[colorName] || (/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(colorName) ? colorName : null);
    }
    return null;
  };

  const getTextColor = (backgroundColor: string): string => {
    const hex = backgroundColor.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness > 128 ? '#000000' : '#ffffff';
  };

  const waitForConnection = (timeoutMs: number = 5000): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const checkInterval = setInterval(() => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          clearInterval(checkInterval);
          clearTimeout(timeout);
          resolve();
        }
      }, 100);
      const timeout = setTimeout(() => {
        clearInterval(checkInterval);
        reject(new Error("Connection timeout"));
      }, timeoutMs);
    });
  };

  // ============ MESSAGE HANDLERS ============

  // WebLLM message handler
  const handleWebLLMMessage = async (text: string) => {
    const userMessage: Message = { id: Date.now().toString(), text, sender: 'user' };
    const botMsgId = (Date.now() + 1).toString();
    const botMessage: Message = { id: botMsgId, text: '', sender: 'bot' };

    setMessages(prev => [...prev, userMessage, botMessage]);
    currentResponseIdRef.current = botMsgId;
    setIsTyping(true);

    // Build conversation history for context
    const conversationHistory = messages
      .filter(m => m.id !== '1') // Skip initial greeting
      .map(m => ({
        role: m.sender === 'user' ? 'user' as const : 'assistant' as const,
        content: m.text
      }));

    await sendWebLLMMessage(
      text,
      conversationHistory,
      // onDelta
      (_delta, fullText) => {
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId ? { ...msg, text: fullText } : msg
        ));
      },
      // onToolCall
      (toolCall, result) => {
        console.log('[Chat] Tool executed:', toolCall.action, result);
      },
      // onComplete
      (finalText) => {
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId ? { ...msg, text: finalText } : msg
        ));
        setIsTyping(false);
      },
      // onError
      (error) => {
        console.error('[Chat] WebLLM error:', error);
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId ? { ...msg, text: isAiMode ? unreachableReply() : `Error: ${error.message}` } : msg
        ));
        setIsTyping(false);
      }
    );
  };

  // OpenAI message handler (for voice mode & fallback)
  const handleOpenAIMessage = async (text: string) => {
    const userMessage: Message = { id: Date.now().toString(), text, sender: 'user' };
    const botMsgId = (Date.now() + 1).toString();
    const botMessage: Message = { id: botMsgId, text: '', sender: 'bot' };

    setMessages(prev => [...prev, userMessage, botMessage]);
    currentResponseIdRef.current = botMsgId;
    setIsTyping(true);

    try {
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId ? { ...msg, text: 'Connecting...' } : msg
        ));
        await waitForConnection(5000);
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId ? { ...msg, text: '' } : msg
        ));
      }

      wsRef.current!.send(JSON.stringify({
        type: "conversation.item.create",
        item: {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text }]
        }
      }));

      wsRef.current!.send(JSON.stringify({ type: "response.create" }));

    } catch (err) {
      console.error("Failed to send message:", err);
      setMessages(prev => prev.map(msg =>
        msg.id === botMsgId
          ? { ...msg, text: isAiMode ? unreachableReply() : "I'm currently disconnected. Please close and reopen the chat." }
          : msg
      ));
      setIsTyping(false);
    }
  };

  // Main send message handler
  const handleSendMessage = async (text: string) => {
    if (!text.trim()) return;

    // Help command
    if (text.toLowerCase().trim() === '\\help') {
      const settings = isAiMode
        ? '- Change text color: Type a color name\n- Leave AI mode: Press Escape or the × button'
        : '- Change text color: Type a color name\n- Resize window: Drag bottom-right corner\n- Move window: Drag header\n- Switch AI model: Use selector in header';
      const helpText = `## SETTINGS\n${settings}\n\n## FUNCTIONS\n- Ask about Pablo's experience\n- Inquire about technical skills\n- Learn about projects\n\n## ACTIONS\n- Write an email to Pablo\n- Set up a meeting\n- Provide contact information`;
      setMessages(prev => [...prev,
      { id: Date.now().toString(), text, sender: 'user' },
      { id: (Date.now() + 1).toString(), text: helpText, sender: 'bot' }
      ]);
      setInputText('');
      return;
    }

    // Color command
    const newColor = isColorCommand(text);
    if (newColor) {
      setUserColor(newColor);
      localStorage.setItem('chatUserColor', newColor);
      const colorName = Object.keys(colorMap).find(key => colorMap[key] === newColor) || newColor;
      setMessages(prev => [...prev,
      { id: Date.now().toString(), text, sender: 'user' },
      { id: (Date.now() + 1).toString(), text: `Great! I've set your message color to ${colorName}.`, sender: 'bot' }
      ]);
      setInputText('');
      return;
    }

    setInputText('');

    // Route to appropriate backend
    if (chatMode === 'voice' || chatBackend === 'openai') {
      await handleOpenAIMessage(text);
    } else {
      await handleWebLLMMessage(text);
    }
  };

  // ============ MODEL SELECTION ============
  const handleModelSwitch = async (modelId: string) => {
    // Save selection to localStorage
    localStorage.setItem('selectedModelId', modelId);

    // Handle GPT-4o selection
    if (modelId === 'gpt-4o') {
      if (chatBackend !== 'openai') {
        setChatBackend('openai');
      }
      return;
    }

    // Handle Local Model selection
    if (chatBackend === 'openai') {
      setChatBackend('webllm');
    }

    if (modelId === currentModelId && chatBackend === 'webllm') return;
    try {
      await switchModelTo(modelId);
    } catch (err) {
      console.error('[Chat] Failed to switch model:', err);
    }
  };

  // ============ MODE TOGGLE ============
  const handleModeToggle = () => {
    const newMode = chatMode === 'text' ? 'voice' : 'text';
    setChatMode(newMode);

    if (newMode === 'voice' && !wsRef.current) {
      connectToOpenAI();
    }
  };

  // ============ DRAG/RESIZE HANDLERS ============
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setDragStart({
      x: e.clientX - (windowPosition.x * window.innerWidth / 100),
      y: e.clientY - (windowPosition.y * window.innerHeight / 100)
    });
  };

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsResizing(true);
    setResizeStart({
      x: e.clientX,
      y: e.clientY,
      width: windowSize.width,
      height: windowSize.height
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = Math.max(0, Math.min(100 - windowSize.width, (e.clientX - dragStart.x) / window.innerWidth * 100));
        const newY = Math.max(0, Math.min(100 - windowSize.height, (e.clientY - dragStart.y) / window.innerHeight * 100));
        setWindowPosition({ x: newX, y: newY });
      }
      if (isResizing) {
        const newWidth = Math.max(20, Math.min(80, (e.clientX - resizeStart.x) / window.innerWidth * 100 + windowSize.width));
        const newHeight = Math.max(20, Math.min(80, (e.clientY - resizeStart.y) / window.innerHeight * 100 + windowSize.height));
        setWindowSize({ width: newWidth, height: newHeight });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };

    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, isResizing, dragStart, resizeStart, windowSize.width, windowSize.height]);

  const handleQuickReply = (reply: string) => handleSendMessage(reply);
  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); handleSendMessage(inputText); };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(inputText); }
  };

  // Only mouse-and-keyboard visitors get the caret at once: on touch screens it would raise the keyboard over the chips.
  useEffect(() => {
    if (isAiMode && window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus({ preventScroll: true });
  }, [isAiMode]);

  // ============ RENDER ============
  const currentModel = AVAILABLE_MODELS.find(m => m.id === currentModelId);

  if (isAiMode) {
    const busy = isTyping || awaitingReply || engineState.status === 'loading';
    const asked = new Set(messages.filter(m => m.sender === 'user').map(m => m.text));
    const followUps = suggestions.filter(s => !asked.has(s)).slice(0, 3);
    const stopFollowing = () => { followRef.current = false; };
    const chip = (suggestion: string, size: string, onPick: () => void) => (
      <button
        key={suggestion}
        type="button"
        // Holding focus in the input keeps the phone keyboard from closing
        onMouseDown={(e) => e.preventDefault()}
        onClick={onPick}
        className={`${size} max-w-full shrink-0 truncate rounded-full border border-white/10 bg-black/60 font-display text-white/85 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white`}
      >
        {suggestion}
      </button>
    );
    const roundButton = 'pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';
    // Shared by the input and the buttons beside it, so the row glides as one when the keyboard moves it
    const rowMotion = reduceMotion ? { duration: 0 } : { type: 'spring' as const, bounce: 0.15, duration: 0.5 };
    const send = () => { if (!busy) handleSendMessage(inputText); };

    return (
      <div ref={aiRootRef} className="flex h-full min-w-0 flex-col gap-2">
        {hasConversation && (
          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            // Any hands-on scrolling hands the view over to the visitor until their next question
            onWheel={stopFollowing}
            onTouchMove={stopFollowing}
            onPointerDown={stopFollowing}
            onKeyDown={stopFollowing}
            className="pointer-events-auto relative min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-1 pt-7 [-webkit-mask-image:linear-gradient(to_bottom,transparent,#000_28px)] [mask-image:linear-gradient(to_bottom,transparent,#000_28px)]"
          >
            {messages.slice(1).filter(m => m.text || m.id === pendingId).map((message) => {
              const isUser = message.sender === 'user';
              const thinking = message.id === pendingId;
              // The default brown reads as window chrome on the board; a chosen colour still applies
              const customColor = isUser && userColor !== 'brown';
              return (
                <motion.div
                  key={message.id}
                  data-id={message.id}
                  data-sender={message.sender}
                  initial={{ opacity: 0, y: reduceMotion ? 0 : 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`min-w-0 break-words rounded-2xl border border-white/10 px-3.5 py-2.5 text-[15px] leading-[1.55] text-white/85 sm:px-4 ${isUser ? 'max-w-[85%] bg-white/10' : 'max-w-[min(92%,36rem)] bg-white/[0.04]'}`}
                    style={customColor ? { backgroundColor: userColor, color: getTextColor(userColor) } : undefined}
                  >
                    {thinking ? (
                      <span className="flex h-[23px] items-center gap-1.5">
                        <span className="sr-only">Typing</span>
                        {[0, 1, 2].map((dot) => (
                          <motion.span
                            key={dot}
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-[0_0_4px_rgba(255,255,255,0.5)]"
                            initial={{ opacity: reduceMotion ? 0.6 : 0.25 }}
                            animate={{ opacity: reduceMotion ? 0.6 : [0.25, 1, 0.25] }}
                            transition={reduceMotion ? { duration: 0 } : { duration: 1.2, repeat: Infinity, delay: dot * 0.2 }}
                          />
                        ))}
                      </span>
                    ) : (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={aiMarkdownComponents}
                      >
                        {message.text}
                      </ReactMarkdown>
                    )}
                  </div>
                </motion.div>
              );
            })}
            <div ref={spacerRef} aria-hidden="true" />
          </div>
        )}

        {engineState.status === 'loading' && (
          <ModelLoadingProgress progress={engineState.progress} modelName={currentModel?.name} />
        )}

        {/* A saved local model has no selector here, so offer the way back to the cloud one */}
        {chatBackend === 'webllm' && (
          <button
            type="button"
            onClick={() => handleModelSwitch('gpt-4o')}
            className="pointer-events-auto min-h-11 self-center px-3 text-xs text-white/60 underline hover:text-white"
          >
            Using a local model. Switch to cloud
          </button>
        )}

        {!hasConversation && (
          <motion.div
            initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : 0.2 }}
            className="pointer-events-auto mt-8 sm:mt-auto flex shrink-0 flex-col items-center gap-2 p-1 sm:flex-row sm:flex-wrap sm:justify-center"
          >
            {suggestions.slice(0, fitCount ?? suggestions.length).map((suggestion) => chip(suggestion, 'h-10 px-4 text-sm sm:h-auto sm:min-h-11', () => {
              if (window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus({ preventScroll: true });
              handleSendMessage(suggestion);
            }))}
          </motion.div>
        )}

        {/* Hidden while typing: with the keyboard open they would squeeze the conversation to a sliver */}
        {hasConversation && !busy && !keyboardOpen && followUps.length > 0 && (
          // mt-auto docks the row and the input even when the log is not filling the space
          <div className="pointer-events-auto mt-auto flex shrink-0 flex-wrap justify-center gap-2 px-1">
            {followUps.map((suggestion) => chip(suggestion, 'h-8 px-3 text-xs', () => {
              // Don't raise the phone keyboard over the reply the visitor just asked for
              if (window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus({ preventScroll: true });
              handleSendMessage(suggestion);
            }))}
          </div>
        )}

        {/* On phones the input sits at the bottom, right above the keyboard when it is open */}
        <div ref={inputRowRef} className="mt-auto flex shrink-0 items-end gap-2 sm:mt-0">
          <motion.button
            layout="position"
            transition={rowMotion}
            type="button"
            onClick={handleModeToggle}
            aria-label={chatMode === 'voice' ? 'Switch to text mode' : 'Switch to voice mode'}
            aria-pressed={chatMode === 'voice'}
            className={`${roundButton} ${chatMode === 'voice' ? 'bg-white text-black' : 'bg-black/60 text-white/70 hover:bg-white/10 hover:text-white'}`}
          >
            {chatMode === 'voice' ? <MessageSquare size={18} /> : <Mic size={18} />}
          </motion.button>

          <motion.form
            layoutId="chat-container"
            transition={rowMotion}
            onSubmit={(e) => { e.preventDefault(); send(); }}
            className="pointer-events-auto min-w-0 flex-1 border border-white/15 bg-neutral-950 focus-within:border-white/40"
            // Inline radius lets framer-motion correct it while the box scales
            style={{ borderRadius: 22 }}
          >
            <motion.div layout="position" className="flex items-end">
              <textarea
                ref={textareaRef}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
                }}
                aria-label="Ask me about Pablo"
                placeholder="Ask me about Pablo"
                // readOnly rather than disabled, so focus and the keyboard stay during a reply
                readOnly={busy}
                rows={1}
                // 16px text stops iOS Safari zooming on focus
                className="max-h-28 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2.5 pl-4 pr-1 text-base leading-6 text-white placeholder-white/50 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={!inputText.trim() || busy}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 disabled:text-white/30 disabled:hover:bg-transparent"
              >
                <Send size={18} />
              </button>
            </motion.div>
          </motion.form>

          <motion.button
            layout="position"
            transition={rowMotion}
            type="button"
            onClick={onClose}
            aria-label="Leave AI mode"
            className={`${roundButton} bg-black/60 text-white/70 hover:bg-white/10 hover:text-white`}
          >
            <X size={18} />
          </motion.button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-md">
      <motion.div
        layoutId="chat-container"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.4 }}
        className="bg-white/5 backdrop-blur-xl border border-white/10 flex flex-col shadow-2xl absolute select-none"
        style={{
          left: `${windowPosition.x}vw`,
          top: `${windowPosition.y}vh`,
          width: `${windowSize.width}vw`,
          height: `${windowSize.height}vh`,
          cursor: isDragging ? 'grabbing' : 'default'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between p-4 border-b border-white/10 bg-white/5 backdrop-blur-sm cursor-grab active:cursor-grabbing"
          onMouseDown={handleMouseDown}
        >
          <div className="flex items-center gap-3">
            <div>
              <h3 className="text-white font-medium">Levrok Labs AI</h3>
              <p className="text-white/60 text-xs">
                {chatBackend === 'webllm'
                  ? `Local AI • ${currentModel?.name || 'Loading...'}`
                  : `Cloud AI • ${chatMode === 'voice' ? 'OpenAI Voice' : 'GPT-4o'}`
                }
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Toggle */}
            <button
              onClick={handleModeToggle}
              className={`p-2 rounded-lg transition-colors ${chatMode === 'voice'
                ? 'bg-blue-500/20 text-blue-400'
                : 'bg-white/10 text-white/60 hover:text-white'
                }`}
              title={chatMode === 'voice' ? 'Switch to Text Mode' : 'Switch to Voice Mode'}
            >
              {chatMode === 'voice' ? <MessageSquare size={16} /> : <Mic size={16} />}
            </button>

            {/* Model Selector (only for text mode) */}
            {chatMode === 'text' && (
              <ModelSelector
                currentModelId={chatBackend === 'openai' ? 'gpt-4o' : currentModelId}
                recommendedModelId={hardware?.recommendedModelId || null}
                onSelectModel={handleModelSwitch}
                disabled={engineState.status === 'loading' || engineState.status === 'switching'}
                isLoading={engineState.status === 'loading' || engineState.status === 'switching'}
                webGpuSupported={hardware?.webgpuSupported ?? false}
              />
            )}

            {/* Close Button */}
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-red-500/80 hover:bg-red-600/90 flex items-center justify-center text-white transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Loading Progress (when loading model) */}
        {engineState.status === 'loading' && (
          <div className="p-4">
            <ModelLoadingProgress
              progress={engineState.progress}
              modelName={AVAILABLE_MODELS.find(m => m.id === currentModelId)?.name}
            />
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <AnimatePresence>
            {messages.map((message) => {
              const isUser = message.sender === 'user';
              const messageStyle = isUser ? {
                backgroundColor: userColor,
                color: getTextColor(userColor)
              } : {
                backgroundColor: '#374151',
                color: 'white'
              };

              return (
                <motion.div
                  key={message.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} max-w-[80%]`}>
                    <div
                      className={`rounded-lg p-3 ${!isUser ? 'border border-black' : ''}`}
                      style={messageStyle}
                    >
                      <div className="text-sm leading-relaxed">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex]}
                          components={markdownComponents}
                        >
                          {message.text}
                        </ReactMarkdown>
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {isTyping && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
              <div className="bg-white/10 backdrop-blur-sm border border-white/10 rounded-lg p-3">
                <div className="flex space-x-1">
                  <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" />
                  <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }} />
                  <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
                </div>
              </div>
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Replies */}
        {messages.length === 1 && (
          <div className="px-4 py-2">
            <div className="flex flex-wrap gap-2">
              {quickReplies.map((reply, index) => (
                <button
                  key={index}
                  onClick={() => handleQuickReply(reply)}
                  className="text-xs bg-white/10 hover:bg-white/20 text-white/90 px-3 py-1 rounded-full transition-colors"
                >
                  {reply}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <form onSubmit={handleSubmit} className="p-4 border-t border-white/10 bg-white/5">
          <div className="flex items-center space-x-2">
            <div className="flex-1 relative">
              <textarea
                ref={textareaRef}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask me anything..."
                className="w-full bg-white/10 border border-white/10 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 placeholder-white/60 resize-none overflow-hidden"
                style={{ minHeight: '40px', '--tw-ring-color': userColor + '90' } as React.CSSProperties}
                disabled={isTyping || engineState.status === 'loading'}
                rows={1}
              />
            </div>
            <button
              type="submit"
              disabled={!inputText.trim() || isTyping || engineState.status === 'loading'}
              className="disabled:bg-white/20 disabled:cursor-not-allowed text-white p-2 rounded-lg transition-colors"
              style={{ backgroundColor: !inputText.trim() || isTyping ? undefined : userColor }}
            >
              <Send size={16} />
            </button>
          </div>
          <p className="text-xs text-white/40 mt-2 text-center">
            Press Enter to send, Shift+Enter for new line
          </p>
        </form>

        {/* Resize Handle */}
        <div
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize bg-white/20 hover:bg-white/30 transition-colors"
          onMouseDown={handleResizeMouseDown}
          style={{ clipPath: 'polygon(100% 0, 0 100%, 100% 100%)' }}
        />
      </motion.div>
    </div>
  );
};

export default ChatInterface;
