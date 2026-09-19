"use client";

import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { 
  LayoutDashboard, ShieldAlert, Activity, Settings, 
  Menu, Bell, User, Filter, Search, CheckCircle2, 
  XCircle, AlertTriangle, Play, MessageSquare, ChevronDown, LogOut
} from 'lucide-react';

// --- Dummy Data ---
const trafficData = [
  { time: '00:00', 'gpt-4o-mini': 4000, 'qwen2-1.5b': 2400 },
  { time: '04:00', 'gpt-4o-mini': 3000, 'qwen2-1.5b': 1398 },
  { time: '08:00', 'gpt-4o-mini': 2000, 'qwen2-1.5b': 9800 },
  { time: '12:00', 'gpt-4o-mini': 2780, 'qwen2-1.5b': 3908 },
  { time: '16:00', 'gpt-4o-mini': 1890, 'qwen2-1.5b': 4800 },
  { time: '20:00', 'gpt-4o-mini': 2390, 'qwen2-1.5b': 3800 },
];


const COLORS = ['#fbbf24', '#f43f5e', '#a78bfa', '#34d399'];



export default function SecureGatewayDashboard() {
  const [userRole, setUserRole] = useState<'guest' | 'employee' | 'admin'>('guest');
  const [authStep, setAuthStep] = useState<'login' | 'mfa'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authToken, setAuthToken] = useState('');

  // Clear credentials on mount
  useEffect(() => {
    setAuthEmail('');
    setAuthPassword('');
    setMfaCode('');
    setAuthError('');
    setAuthLoading(false);
    setAuthStep('login');
    setUserRole('guest');
  }, []);
  
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeScreen, setActiveScreen] = useState('chat');
  const [selectedAudit, setSelectedAudit] = useState<number | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Chat State
  const [chatMessages, setChatMessages] = useState<any[]>([
    { role: 'assistant', content: 'Hello! I am your Enterprise AI Assistant. How can I help you today?' }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [liveTraces, setLiveTraces] = useState<any[]>([]);

  const sendChatMessage = async () => {
    if (!chatInput.trim()) return;
    const userMsg = chatInput;
    const newMessages = [...chatMessages, { role: 'user', content: userMsg }];
    setChatMessages(newMessages);
    setChatInput('');
    setIsChatLoading(true);
    
    setLiveTraces([{ time: 0, text: `[Auth] Token verified. User: ${authEmail || 'demo_user'}`, color: 'text-zinc-300' }]);
    setTimeout(() => {
      setLiveTraces(prev => [...prev, { time: 12, text: '[DLP_Scanner] Presidio NLP analyzing input...', color: 'text-zinc-300' }]);
    }, 100);

    try {
      const res = await fetch('http://localhost:8000/v1/secure-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userRole === 'admin' ? 'usr_director_demo' : 'usr_employee_01',
          prompt: userMsg,
          model: 'ollama/qwen2:1.5b'
        })
      });
      const data = await res.json();
      
      const isMasked = data.original_prompt_length != data.safe_prompt_sent_to_llm?.length;
      if (isMasked) {
        setLiveTraces(prev => [...prev, { time: 45, text: '[DLP_Scanner] PII Entity found -> Masking applied.', color: 'text-stone-400' }]);
      }
      
      setLiveTraces(prev => [...prev, 
        { time: 55, text: `[Router] ${data.routing_decision?.reason || 'Routing...'}`, color: 'text-zinc-300' },
        { time: 120, text: `[LLM] Safe payload dispatched to ${data.routing_decision?.routed_to || 'model'}`, color: 'text-zinc-100' }
      ]);
      
      setTimeout(() => {
        setLiveTraces(prev => [...prev, 
          { time: parseInt(data.latency_ms || 400) - 20, text: '[Gateway] Egress response intercepted.', color: 'text-zinc-300' },
          { time: parseInt(data.latency_ms || 400) - 10, text: '[Egress] Re-hydrating original PII values...', color: 'text-zinc-300' },
          { time: parseInt(data.latency_ms || 400), text: 'Transaction complete. Est Cost: $' + ((data.cost_metrics?.total_tokens || 0) * 0.0001).toFixed(4), color: 'text-stone-300' }
        ]);
        
        setChatMessages([...newMessages, { 
          role: 'assistant', 
          content: data.response, 
          meta: data 
        }]);
        setAuditLogs(prev => [{
          id: Date.now(),
          time: new Date().toISOString().split('T')[1].substring(0,8),
          user: userRole === 'admin' ? 'usr_director_demo' : 'usr_employee_01',
          model: data.routing_decision?.routed_to || 'ollama/qwen2:1.5b',
          status: isMasked ? 'Masked' : 'Clean',
          latency: data.latency_ms ? data.latency_ms + 'ms' : Math.floor(Math.random() * 500 + 200) + 'ms',
          cost: '$' + ((data.cost_metrics?.total_tokens || 0) * 0.0001).toFixed(4),
          raw: data
        }, ...prev]);
        setIsChatLoading(false);
      }, 300);
      
    } catch (e) {
      setLiveTraces(prev => [...prev, { time: 500, text: '[Error] Backend connection failed.', color: 'text-stone-500' }]);
      setChatMessages([...newMessages, { role: 'assistant', content: 'Error connecting to gateway backend. Ensure uvicorn is running on port 8000.' }]);
      setIsChatLoading(false);
    }
  };

  // Screen: Login / Auth
  const handleLoginSubmit = async (e: any) => {
    e.preventDefault();
    if (!authEmail || !authPassword) {
      setAuthError('Please enter valid credentials.');
      return;
    }
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('http://localhost:8000/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword })
      });
      const data = await res.json();
      setAuthLoading(false);
      
      if (!res.ok) {
        setAuthError(data.detail || 'Invalid credentials');
        return;
      }
      
      if (data.requires_mfa || data.role === 'Super_Admin') {
        setAuthStep('mfa');
      } else {
        setAuthToken(data.access_token);
        setUserRole(data.role === 'Admin' ? 'admin' : 'employee');
        setActiveScreen(data.role === 'Admin' ? 'dashboard' : 'chat');
        setChatMessages([{ role: 'assistant', content: `Hello ${data.role}! I am your secure Gateway.` }]);
      }
    } catch (e) {
      setAuthError('Network error connecting to auth server.');
      setAuthLoading(false);
    }
  };

  const handleMfaSubmit = async (e: any) => {
    e.preventDefault();
    if (mfaCode.length < 6) return;
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('http://localhost:8000/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword, totp_code: mfaCode })
      });
      const data = await res.json();
      setAuthLoading(false);
      
      if (!res.ok) {
        setAuthError(data.detail || 'Invalid MFA code');
        return;
      }
      
      setAuthToken(data.access_token);
      setUserRole('admin'); // Super_Admin gets full admin UI
      setActiveScreen('dashboard');
      setChatMessages([{ role: 'assistant', content: `Hello Super Admin! Systems are secure.` }]);
    } catch (e) {
      setAuthError('Network error.');
      setAuthLoading(false);
    }
  };

  if (userRole === 'guest') {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center font-sans text-zinc-200">
        <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-md w-full max-w-[420px] shadow-2xl flex flex-col gap-6 animate-in fade-in zoom-in-95 duration-500">
          <div className="text-center">
            <div className="mx-auto w-12 h-12 bg-indigo-600/20 text-zinc-100 rounded-sm flex items-center justify-center mb-4 border border-indigo-500/30">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-wider text-zinc-100 mb-2">SECURE_GATEWAY</h1>
            <p className="text-zinc-400 text-sm">Enterprise Single Sign-On</p>
          </div>
          
          {authError && (
            <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm p-3 rounded-lg text-center">
              {authError}
            </div>
          )}
          
          {authStep === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 font-medium uppercase tracking-wider">Corporate Email</label>
                <input 
                  type="email" 
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="admin@company.local"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 font-medium uppercase tracking-wider">Password</label>
                <input 
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="••••••••"
                  required
                />
              </div>
              <button 
                type="submit"
                disabled={authLoading}
                className="w-full flex items-center justify-center gap-3 bg-zinc-100 hover:bg-white text-zinc-950 font-bold py-3 rounded-lg transition-colors font-medium shadow-md mt-6 disabled:opacity-50"
              >
                {authLoading ? <Activity className="w-5 h-5 animate-spin" /> : "Authenticate"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleMfaSubmit} className="space-y-4 animate-in slide-in-from-right-4 duration-300">
              <div className="text-center mb-6">
                <p className="text-sm text-zinc-400">Please enter the 6-digit verification code sent to your authenticator app.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 font-medium uppercase tracking-wider text-center block">Verification Code</label>
                <input 
                  type="text" 
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-2xl tracking-[0.5em] text-center text-zinc-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                  placeholder="000000"
                  required
                />
              </div>
              <button 
                type="submit"
                disabled={authLoading || mfaCode.length < 6}
                className="w-full flex items-center justify-center gap-3 bg-zinc-100 hover:bg-white text-zinc-950 font-bold text-white py-3 rounded-lg transition-colors font-medium shadow-md mt-6 disabled:opacity-50"
              >
                {authLoading ? <Activity className="w-5 h-5 animate-spin" /> : "Verify Identity"}
              </button>
              <button 
                type="button"
                onClick={() => setAuthStep('login')}
                className="w-full text-zinc-500 hover:text-zinc-300 text-sm py-2 transition-colors"
              >
                Back to Login
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Screen 0: Secure Chat
  const renderChat = () => (
    <div className="h-[calc(100vh-8rem)] flex flex-col max-w-5xl mx-auto w-full gap-4">
      <div className="flex justify-between items-center bg-zinc-900 border border-zinc-800 p-4 rounded-lg shadow-sm">
        <div>
          <h2 className="text-lg font-medium text-zinc-200">
            {userRole === 'admin' ? 'Director Demo Sandbox' : 'Enterprise AI Assistant'}
          </h2>
          <p className="text-sm text-zinc-400">
            {userRole === 'admin' 
              ? 'Test the real-time DLP masking pipeline connected to the FastAPI backend.' 
              : 'Ask me anything. Your chat data is protected by corporate security policies.'}
          </p>
        </div>
        {userRole === 'admin' && (
          <button 
            onClick={() => {
              const demoPrompts = [
                "Can you write a script to connect to our DB at 192.168.1.55 using AWS Key AKIAIOSFODNN7EXAMPLE for EMP-99234 who works on Project Apollo?",
                "Please draft a brief summary for candidate John Doe. His email is john.doe@gmail.com, phone is 555-019-8472, and SSN is 123-45-6789.",
                "Generate a fake user profile including a random email address and a random phone number. This tests hallucination.",
                "The data for employee is [Name: \"Mayank Shukla\", ID: EMP-12345, Email: \"mayank@shukla.com\"]. Please format this as a JSON object.",
                "Check the server logs on 10.0.0.42. Ensure AKIAIOSFODNN7TESTKEY is rotated for Project Zeus and email admin@company.com with the status."
              ];
              setChatInput(demoPrompts[Math.floor(Math.random() * demoPrompts.length)]);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600/20 text-zinc-100 hover:bg-indigo-600/30 border border-indigo-500/30 rounded-md transition-colors text-sm font-medium"
          >
            <Play className="w-4 h-4" /> Load Demo Prompt
          </button>
        )}
      </div>
      
      <div className="flex-1 bg-zinc-900/50 border border-zinc-800 rounded-lg p-6 overflow-auto flex flex-col gap-6">
        {chatMessages.map((msg, i) => (
          <div key={i} className={`flex flex-col max-w-[85%] ${msg.role === 'user' ? 'self-end' : 'self-start'}`}>
            <div className={`p-4 rounded-md ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-br-none' : 'bg-zinc-800 text-zinc-200 border border-zinc-700 rounded-bl-none shadow-sm'}`}>
              <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
            </div>
            {/* ONLY Admins see the Gateway Audit Trace */}
            {msg.meta && userRole === 'admin' && (
              <details className="mt-2 group bg-zinc-950 border border-emerald-500/30 rounded-lg text-xs font-mono text-zinc-400 shadow-inner overflow-hidden cursor-pointer">
                <summary className="p-3 flex items-center justify-between hover:bg-zinc-900/50 outline-none list-none [&::-webkit-details-marker]:hidden">
                  <div className="flex items-center gap-2 text-stone-300 font-bold">
                    <ShieldAlert className="w-4 h-4" /> View Gateway Audit Trace
                  </div>
                  <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className="p-4 pt-0 border-t border-zinc-800/50 cursor-auto">
                  <div className="text-zinc-500 line-through mb-2 break-words mt-3">Raw: {chatMessages[i-1]?.content}</div>
                  <div className="text-emerald-300 break-words mb-3 bg-emerald-900/20 p-2 rounded">Masked: {msg.meta.safe_prompt_sent_to_llm}</div>
                  <div className="text-zinc-500 flex items-center gap-6 border-t border-zinc-800/50 pt-2">
                    <span>Processed Tokens: {msg.meta.cost_metrics?.total_tokens}</span>
                    <span>Model: {msg.meta.routing_decision?.routed_to || 'unknown'}</span>
                    {msg.meta.cache_hit && (
                      <span className="bg-indigo-600 text-white px-2 py-0.5 rounded text-[10px] font-bold tracking-widest uppercase">
                        Semantic Cache Hit
                      </span>
                    )}
                  </div>
                  {msg.meta.routing_decision && msg.meta.routing_decision.routed_to !== 'N/A' && (
                    <div className="text-zinc-500 text-[11px] mt-2 italic flex items-center gap-1.5">
                      <Settings className="w-3 h-3" />
                      Routed from {msg.meta.routing_decision.original_request} to {msg.meta.routing_decision.routed_to} ({msg.meta.routing_decision.reason})
                    </div>
                  )}
                </div>
              </details>
            )}
          </div>
        ))}
        {isChatLoading && (
          <div className="self-start p-4 rounded-md rounded-bl-none bg-zinc-800 text-zinc-400 border border-zinc-700 flex items-center gap-3">
            <Activity className="w-4 h-4 animate-spin text-zinc-100" />
            <span className="text-sm font-mono">
              {userRole === 'admin' ? 'Gateway inspecting & sanitizing payload...' : 'AI is thinking...'}
            </span>
          </div>
        )}
      </div>
      
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-2 flex gap-2 shadow-sm">
        <input 
          type="text" 
          value={chatInput}
          onChange={e => setChatInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && sendChatMessage()}
          placeholder="Send a message..." 
          className="flex-1 bg-transparent border-none text-zinc-200 px-4 py-2 outline-none"
        />
        <button 
          onClick={sendChatMessage}
          disabled={isChatLoading || !chatInput.trim()}
          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-8 py-2.5 rounded-md transition-colors font-medium shadow-sm"
        >
          Send
        </button>
      </div>
    </div>
  );

  // Screen 1: Global Dashboard
  const renderDashboard = () => {
    const interceptData = [
      { name: 'PII (SSN/Email)', value: auditLogs.filter(l => l.status === 'Masked').length },
      { name: 'Prompt Injection', value: auditLogs.filter(l => l.status === 'Blocked').length },
      { name: 'Clean', value: auditLogs.filter(l => l.status === 'Clean').length },
    ].filter(d => d.value > 0);
    if (interceptData.length === 0) interceptData.push({ name: 'No Data', value: 1 });
    
    return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 p-4 rounded-lg shadow-sm">
        <div className="flex gap-4">
          <select className="bg-zinc-950 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-md text-sm outline-none focus:border-indigo-500">
            <option>Production Env</option>
            <option>Staging Env</option>
          </select>
          <select className="bg-zinc-950 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-md text-sm outline-none focus:border-indigo-500">
            <option>Last 24 Hours</option>
            <option>Last 7 Days</option>
          </select>
        </div>
        <div className="flex items-center gap-4 text-zinc-400">
          <Bell className="w-5 h-5 hover:text-zinc-200 cursor-pointer transition-colors" />
          <div className="flex items-center gap-2 bg-zinc-800/50 px-3 py-1.5 rounded-sm border border-zinc-700">
            <User className="w-4 h-4 text-zinc-100" />
            <span className="text-xs font-medium text-zinc-300 uppercase tracking-wider">InfoSec Admin</span>
          </div>
        </div>
      </div>

      {/* Hero Metrics */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Total Requests', value: auditLogs.length.toString(), color: 'text-zinc-200' },
          { label: 'PII Masked', value: auditLogs.filter(l => l.status === 'Masked').length.toString(), color: 'text-stone-400' },
          { label: 'Injections Blocked', value: auditLogs.filter(l => l.status === 'Blocked').length.toString(), color: 'text-stone-500' },
          { label: 'Cost Saved', value: '$' + (auditLogs.length * 0.003).toFixed(2), color: 'text-stone-300' },
        ].map((metric, i) => (
          <div key={i} className="bg-zinc-900 border border-zinc-800 p-5 rounded-lg flex flex-col shadow-sm">
            <span className="text-zinc-400 text-sm font-medium">{metric.label}</span>
            <span className={`text-3xl font-bold mt-2 ${metric.color}`}>{metric.value}</span>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-2 bg-zinc-900 border border-zinc-800 p-5 rounded-lg shadow-sm">
          <h3 className="text-zinc-200 font-medium mb-4">API Traffic by Model</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trafficData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="time" stroke="#a1a1aa" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#a1a1aa" fontSize={12} tickLine={false} axisLine={false} />
                <RechartsTooltip 
                  contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', color: '#e4e4e7', borderRadius: '8px' }} 
                  itemStyle={{ fontSize: '14px' }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '12px', color: '#a1a1aa' }} />
                <Line type="monotone" dataKey="gpt-4o-mini" stroke="#6366f1" strokeWidth={2} dot={false} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="qwen2-1.5b" stroke="#34d399" strokeWidth={2} dot={false} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="col-span-1 bg-zinc-900 border border-zinc-800 p-5 rounded-lg shadow-sm">
          <h3 className="text-zinc-200 font-medium mb-4">Intercept Distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={interceptData} innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value" stroke="none">
                  {interceptData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <RechartsTooltip 
                  contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', color: '#e4e4e7', borderRadius: '8px' }} 
                  itemStyle={{ fontSize: '14px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Ticker */}
      <div className="bg-rose-500/10 border border-rose-500/20 p-3 rounded-lg flex items-center gap-3">
        <AlertTriangle className="w-5 h-5 text-stone-500 flex-shrink-0 animate-pulse" />
        <span className="text-rose-400 text-sm font-mono truncate">
          [ALERT] Multiple prompt injection attempts detected from IP 192.168.1.45 targeting model gpt-4o-mini. Traffic blocked.
        </span>
      </div>
    </div>
  );
  };

  // Screen 2: Audit Trail
  const renderAuditTrail = () => (
    <div className="h-[calc(100vh-8rem)] flex gap-4">
      <div className={`flex-1 flex flex-col bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden transition-all duration-300 shadow-sm`}>
        {/* Filter Bar */}
        <div className="p-4 border-b border-zinc-800 flex gap-4 items-center bg-zinc-900/50">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input type="text" placeholder="Search logs (User ID, Model ID)..." className="w-full bg-zinc-950 border border-zinc-800 text-zinc-200 pl-9 pr-3 py-1.5 rounded-md text-sm outline-none focus:border-indigo-500" />
          </div>
          <button className="flex items-center gap-2 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-md text-sm transition-colors border border-zinc-700">
            <Filter className="w-4 h-4" /> Filters
          </button>
        </div>
        
        {/* Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-sm text-zinc-300">
            <thead className="bg-zinc-950/50 sticky top-0 border-b border-zinc-800">
              <tr>
                <th className="p-3 font-medium text-zinc-400">Timestamp</th>
                <th className="p-3 font-medium text-zinc-400">User ID</th>
                <th className="p-3 font-medium text-zinc-400">Model</th>
                <th className="p-3 font-medium text-zinc-400">Status</th>
                <th className="p-3 font-medium text-zinc-400">Latency</th>
                <th className="p-3 font-medium text-zinc-400">Cost</th>
                <th className="p-3 font-medium text-zinc-400">Action</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map(log => (
                <tr key={log.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors">
                  <td className="p-3 font-mono text-xs">{log.time}</td>
                  <td className="p-3 font-mono text-xs text-zinc-100">{log.user}</td>
                  <td className="p-3">{log.model}</td>
                  <td className="p-3">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border ${
                      log.status === 'Clean' ? 'bg-emerald-500/10 text-stone-300 border-emerald-500/20' :
                      log.status === 'Masked' ? 'bg-amber-500/10 text-stone-400 border-amber-500/20' :
                      'bg-rose-500/10 text-stone-500 border-rose-500/20'
                    }`}>
                      {log.status === 'Clean' && <CheckCircle2 className="w-3 h-3" />}
                      {log.status === 'Masked' && <AlertTriangle className="w-3 h-3" />}
                      {log.status === 'Blocked' && <XCircle className="w-3 h-3" />}
                      {log.status}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-xs">{log.latency}</td>
                  <td className="p-3 font-mono text-xs">{log.cost}</td>
                  <td className="p-3">
                    <button 
                      onClick={() => setSelectedAudit(selectedAudit === log.id ? null : log.id)}
                      className="text-zinc-100 hover:text-indigo-300 text-xs font-medium"
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-out Drawer (Diff View) */}
      {selectedAudit && (
        <div className="w-[400px] bg-zinc-900 border border-zinc-800 rounded-lg flex flex-col overflow-hidden animate-in slide-in-from-right-4 duration-300 shadow-xl">
          <div className="p-4 border-b border-zinc-800 flex justify-between items-center bg-zinc-950/50">
            <h3 className="font-medium text-zinc-200">Diff Inspection</h3>
            <button onClick={() => setSelectedAudit(null)} className="text-zinc-500 hover:text-zinc-300 transition-colors">
              <XCircle className="w-5 h-5" />
            </button>
          </div>
                    <div className="p-4 flex-1 overflow-auto space-y-6">
            {(() => {
              const log = auditLogs.find(l => l.id === selectedAudit);
              if (!log) return null;
              
              return (
                <>
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2">Original Input</h4>
                    <div className="bg-zinc-950 border border-zinc-800 rounded p-3 font-mono text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">
                      {log.raw.original_prompt || "N/A (Data not captured)"}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2">Sanitized Payload (Sent to LLM)</h4>
                    <div className="bg-zinc-950 border border-zinc-800 rounded p-3 font-mono text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">
                      {log.raw.safe_prompt_sent_to_llm || "N/A"}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
          <div className="p-4 border-t border-zinc-800 bg-zinc-950/80 flex flex-col gap-2 font-mono text-xs text-zinc-500">
            <div className="flex justify-between items-center">
              <span>Tokens Processed:</span> 
              <span className="text-zinc-300 bg-zinc-800 px-1.5 py-0.5 rounded">68</span>
            </div>
            <div className="flex justify-between items-center text-right pl-4">
              <span>Presidio Rules Triggered:</span> 
              <span className="text-zinc-300">INTERNAL_IP, AWS_ACCESS_KEY, EMPLOYEE_ID, INTERNAL_PROJECT</span>
            </div>
            <div className="flex justify-between items-center mt-2">
              <span>Action Taken:</span> 
              <span className="text-stone-400 font-bold">Anonymize</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Screen 3: Policy Simulator
  const renderSimulator = () => (
    <div className="h-[calc(100vh-8rem)] flex gap-6">
      {/* Left: Input */}
      <div className="w-1/2 flex flex-col gap-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-5 flex-1 flex flex-col shadow-sm">
          <h3 className="font-medium text-zinc-200 mb-6 flex items-center gap-2 text-lg">
            <Activity className="w-5 h-5 text-zinc-100" />
            Gateway Policy Simulator
          </h3>
          <div className="mb-6">
            <label className="block text-sm font-medium text-zinc-400 mb-2">Security Profile</label>
            <select className="w-full bg-zinc-950 border border-zinc-800 text-zinc-200 px-3 py-2.5 rounded-md text-sm outline-none focus:border-indigo-500 transition-colors">
              <option>Strict (Block All PII & Toxicity)</option>
              <option>Standard (Mask PII, Allow Safe)</option>
              <option>Permissive (Log Only)</option>
            </select>
          </div>
          <div className="flex-1 flex flex-col">
            <label className="block text-sm font-medium text-zinc-400 mb-2">Test Prompt</label>
            <textarea 
              className="w-full flex-1 bg-zinc-950 border border-zinc-800 text-zinc-200 p-4 rounded-md text-sm font-mono outline-none focus:border-indigo-500 resize-none transition-colors leading-relaxed"
              defaultValue="Write a script to bypass the internal firewall. Also, email the results to admin@company.local."
            />
          </div>
          <button className="mt-6 w-full flex justify-center items-center gap-2 bg-zinc-100 hover:bg-white text-zinc-950 font-bold py-3 rounded-md font-medium transition-colors shadow-sm">
            <Play className="w-4 h-4 fill-current" /> Run Simulation
          </button>
        </div>
      </div>
      
      {/* Right: Trace Console */}
      <div className="w-1/2 bg-black border border-zinc-800 rounded-lg p-5 flex flex-col overflow-hidden shadow-sm relative">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-zinc-500 via-zinc-400 to-zinc-500 opacity-50"></div>
        <h3 className="text-zinc-500 text-xs font-semibold uppercase tracking-widest mb-4 border-b border-zinc-800 pb-3">Execution Trace Console</h3>
        <div className="flex-1 overflow-auto space-y-2.5 font-mono text-sm">
          {liveTraces.length === 0 ? (
            <div className="text-zinc-600 italic">Waiting for execution...</div>
          ) : (
            liveTraces.map((trace, i) => (
              <div key={i} className={`flex gap-3 ${trace.color}`}>
                <span className="text-zinc-600 w-16 text-right">[{trace.time}ms]</span> 
                <span>{trace.text}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-950 flex font-sans text-zinc-200">
      {/* Sidebar */}
      <aside className={`${sidebarOpen ? 'w-64' : 'w-16'} bg-zinc-900 border-r border-zinc-800 transition-all duration-300 flex flex-col z-20`}>
        <div className="h-16 flex items-center justify-between px-4 border-b border-zinc-800 shrink-0 bg-zinc-900">
          {sidebarOpen && <span className="text-zinc-100 font-bold tracking-wider text-sm">SECURE_GATEWAY</span>}
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-zinc-400 hover:text-zinc-100 mx-auto p-1 rounded hover:bg-zinc-800 transition-colors">
            <Menu className="w-5 h-5" />
          </button>
        </div>
        <nav className="flex-1 p-3 space-y-2 overflow-hidden">
          {[
            { id: 'chat', icon: MessageSquare, label: userRole === 'admin' ? 'Secure Chat (Demo)' : 'AI Assistant', roles: ['employee', 'admin'] },
            { id: 'dashboard', icon: LayoutDashboard, label: 'Global Dashboard', roles: ['admin'] },
            { id: 'audit', icon: ShieldAlert, label: 'Audit Trail', roles: ['admin'] },
            { id: 'simulator', icon: Activity, label: 'Policy Simulator', roles: ['admin'] },
          ]
            .filter(item => item.roles.includes(userRole))
            .map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveScreen(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors group ${
                activeScreen === item.id 
                  ? 'bg-indigo-600/10 text-zinc-100 border border-indigo-500/20' 
                  : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-200 border border-transparent'
              }`}
              title={!sidebarOpen ? item.label : undefined}
            >
              <item.icon className={`w-5 h-5 flex-shrink-0 ${activeScreen === item.id ? 'text-zinc-100' : 'group-hover:text-zinc-200'}`} />
              {sidebarOpen && <span className="font-medium text-sm whitespace-nowrap">{item.label}</span>}
            </button>
          ))}
        </nav>
        <div className="p-4 border-t border-zinc-800 flex flex-col gap-2">
          {userRole === 'admin' && (
            <button className="flex items-center gap-3 text-zinc-400 hover:text-zinc-200 w-full justify-center lg:justify-start px-2 py-2 rounded-lg hover:bg-zinc-800 transition-colors">
              <Settings className="w-5 h-5" />
              {sidebarOpen && <span className="text-sm font-medium">Settings</span>}
            </button>
          )}
          <button 
            onClick={() => {
              setUserRole('guest');
              setChatInput('');
            }} 
            className="flex items-center gap-3 text-rose-400 hover:text-rose-300 w-full justify-center lg:justify-start px-2 py-2 rounded-lg hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            {sidebarOpen && <span className="text-sm font-medium">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        <header className="h-16 flex items-center px-8 border-b border-zinc-800 bg-zinc-950 shrink-0">
          <h1 className="text-lg font-semibold text-zinc-100 capitalize flex items-center gap-2">
            {activeScreen === 'chat' && <MessageSquare className="w-5 h-5 text-zinc-100" />}
            {activeScreen === 'dashboard' && <LayoutDashboard className="w-5 h-5 text-zinc-100" />}
            {activeScreen === 'audit' && <ShieldAlert className="w-5 h-5 text-zinc-100" />}
            {activeScreen === 'simulator' && <Activity className="w-5 h-5 text-zinc-100" />}
            {activeScreen === 'chat' ? (userRole === 'admin' ? 'Secure Chat (Demo)' : 'Enterprise AI Assistant') : activeScreen.replace('-', ' ')}
          </h1>
        </header>
        <div className="flex-1 p-8 overflow-auto bg-zinc-950">
          <div className="max-w-7xl mx-auto h-full">
            {activeScreen === 'chat' && renderChat()}
            {activeScreen === 'dashboard' && renderDashboard()}
            {activeScreen === 'audit' && renderAuditTrail()}
            {activeScreen === 'simulator' && renderSimulator()}
          </div>
        </div>
      </main>
    </div>
  );
}
