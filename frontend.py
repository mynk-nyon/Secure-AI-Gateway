"""
Enterprise Secure Cloud AI Gateway - Streamlit Dashboard
========================================================

Minimalist UI inspired by Sakana AI (clean, stark, red accents).
"""

from __future__ import annotations

import time
from typing import Any, Dict

import requests
import streamlit as st

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
BACKEND_URL: str = "http://localhost:8000"
CHAT_ENDPOINT: str = f"{BACKEND_URL}/v1/secure-chat"

MODEL_OPTIONS: list[str] = [
    "mock/dummy-response",
    "openai/gpt-4o-mini",
    "groq/llama3-8b-8192",
    "ollama/llama3.1",
]

# ---------------------------------------------------------------------------
# Page configuration
# ---------------------------------------------------------------------------
st.set_page_config(
    page_title="Secure AI Gateway",
    page_icon="🔴",
    layout="centered",
    initial_sidebar_state="collapsed"
)

# ---------------------------------------------------------------------------
# Session State Initialization
# ---------------------------------------------------------------------------
if "messages" not in st.session_state:
    st.session_state.messages = []
if "gateway_payload" not in st.session_state:
    st.session_state.gateway_payload = None
if "gateway_error" not in st.session_state:
    st.session_state.gateway_error = None
if "theme" not in st.session_state:
    st.session_state.theme = "Light"

# FinOps & Performance Metrics
if "total_tokens" not in st.session_state:
    st.session_state.total_tokens = 0
if "last_latency" not in st.session_state:
    st.session_state.last_latency = 0.0

# ---------------------------------------------------------------------------
# Theme Injection (Sakana AI Inspired)
# ---------------------------------------------------------------------------
def apply_custom_theme():
    if st.session_state.theme == "Dark":
        bg_color = "#0A0A0A"
        text_color = "#E0E0E0"
        border_color = "rgba(255, 255, 255, 0.15)"
        accent_color = "#E60012"  # Sakana Red
        glow_color = "rgba(230, 0, 18, 0.15)"
    else:
        bg_color = "#F5F5F5"
        text_color = "#111111"
        border_color = "rgba(0, 0, 0, 0.15)"
        accent_color = "#E60012"  # Sakana Red
        glow_color = "rgba(230, 0, 18, 0.1)"

    custom_css = f"""
    <style>
    .stApp {{
        background-color: {bg_color} !important;
        background-image: radial-gradient(circle at center, rgba(128,128,128,0.03) 0%, transparent 100%);
    }}
    
    .stApp, .stMarkdown, .stMarkdown p, .stMarkdown li, .stMarkdown span {{
        color: {text_color} !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }}
    
    /* Futuristic Outline for Chat Bubbles */
    .stChatMessage {{
        background-color: transparent !important;
        border-radius: 4px !important;
        padding: 20px;
        border: 1px solid {border_color};
        margin-bottom: 15px;
        box-shadow: inset 0 0 10px rgba(0,0,0,0.02);
        transition: border 0.3s ease;
    }}
    .stChatMessage:hover {{
        border: 1px solid {accent_color};
    }}

    .main-title {{
        text-align: center;
        color: {text_color} !important;
        font-family: 'Georgia', serif;
        font-weight: 400;
        letter-spacing: 2px;
        padding-top: 2rem;
        padding-bottom: 0.5rem;
    }}
    
    .subtitle {{
        text-align: center;
        color: {accent_color} !important;
        font-family: 'Courier New', Courier, monospace;
        font-size: 0.85rem;
        font-weight: 600;
        letter-spacing: 3px;
        text-transform: uppercase;
        padding-bottom: 3rem;
    }}
    
    /* Futuristic Outline Metric Cards */
    div[data-testid="metric-container"] {{
        background-color: transparent !important;
        border: 1px solid {border_color} !important;
        border-left: 2px solid {accent_color} !important;
        padding: 20px !important;
        border-radius: 2px !important;
        box-shadow: inset 0 0 15px {glow_color} !important;
        backdrop-filter: blur(4px);
        transition: all 0.3s ease;
    }}
    
    div[data-testid="metric-container"]:hover {{
        border-color: {accent_color} !important;
        box-shadow: inset 0 0 25px {glow_color}, 0 0 15px {glow_color} !important;
    }}
    
    div[data-testid="stMetricLabel"] > div {{
        color: {text_color} !important;
        opacity: 0.6;
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 2px;
        font-family: 'Courier New', Courier, monospace;
    }}
    
    div[data-testid="stMetricValue"] > div {{
        color: {text_color} !important;
        font-family: 'Georgia', serif;
        font-weight: 400;
    }}
    
    /* Square inputs and buttons for futuristic outline feel */
    .stButton>button {{
        background-color: transparent !important;
        border-radius: 2px !important;
        border: 1px solid {border_color} !important;
        transition: all 0.3s ease;
    }}
    .stButton>button:hover {{
        border-color: {accent_color} !important;
        color: {accent_color} !important;
        box-shadow: 0 0 10px {glow_color} !important;
    }}
    
    .stTextInput>div>div>input, .stSelectbox>div>div>div {{
        background-color: transparent !important;
        border-radius: 2px !important;
        border: 1px solid {border_color} !important;
    }}
    
    header {{
        background: transparent !important;
    }}
    </style>
    """
    st.markdown(custom_css, unsafe_allow_html=True)

apply_custom_theme()

# ---------------------------------------------------------------------------
# Sidebar (Settings & Audit Console)
# ---------------------------------------------------------------------------
with st.sidebar:
    st.title("Gateway Settings")
    
    col1, col2 = st.columns(2)
    with col1:
        if st.button("Dark Mode", use_container_width=True):
            st.session_state.theme = "Dark"
            st.rerun()
    with col2:
        if st.button("Light Mode", use_container_width=True):
            st.session_state.theme = "Light"
            st.rerun()
            
    st.divider()
    
    selected_model: str = st.selectbox("Target Model", options=MODEL_OPTIONS)
    user_id: str = st.text_input("User Identity", value="usr_hr_9942")
    st.caption("All prompts are scrubbed of PII prior to routing.")
    
    st.divider()
    
    st.subheader("Audit Console")
    payload: Any = st.session_state.gateway_payload
    error: Any = st.session_state.gateway_error
    
    if payload is not None:
        st.success("Prompt Secured")
        st.caption("Sanitized Payload:")
        st.code(payload.get("safe_prompt_sent_to_llm", ""), language="text")
        
        with st.expander("View Raw JSON"):
            st.json(payload)
            
    elif error is not None:
        st.error(f"Error: {error}")

# ---------------------------------------------------------------------------
# Main UI
# ---------------------------------------------------------------------------
st.markdown("<h1 class='main-title'>SECURE AI GATEWAY</h1>", unsafe_allow_html=True)
st.markdown("<div class='subtitle'>Enterprise Intelligence Layer</div>", unsafe_allow_html=True)

# Calculate FinOps cost (Dummy pricing: $0.15 per 1M tokens)
est_cost = (st.session_state.total_tokens / 1_000_000) * 0.15

m1, m2, m3, m4 = st.columns(4)
m1.metric("Total Tokens", f"{st.session_state.total_tokens:,}")
m2.metric("FinOps Cost", f"${est_cost:.4f}")
m3.metric("Last Latency", f"{st.session_state.last_latency:.2f}s")
m4.metric("DLP Status", "ACTIVE")

st.write("")
st.write("")

# Render chat history
for msg in st.session_state.messages:
    with st.chat_message(msg["role"]):
        st.markdown(msg["content"])

# Chat input at bottom
if prompt := st.chat_input("Input prompt..."):
    st.session_state.messages.append({"role": "user", "content": prompt})
    with st.chat_message("user"):
        st.markdown(prompt)

    payload_data: Dict[str, Any] = {
        "user_id": user_id,
        "prompt": prompt,
        "model": selected_model,
    }

    with st.chat_message("assistant"):
        with st.status("Processing request...", expanded=True) as status:
            st.write("Masking sensitive data...")
            
            start_time = time.time()
            try:
                resp = requests.post(CHAT_ENDPOINT, json=payload_data, timeout=60)
                resp.raise_for_status()
                data = resp.json()
                
                latency = time.time() - start_time
                st.session_state.last_latency = latency
                
                st.write("Routing to inference engine...")
                llm_text = data.get("response", "(no response returned)")
                
                # Update metrics
                usage = data.get("cost_metrics", {})
                tokens_used = usage.get("total_tokens", 0)
                st.session_state.total_tokens += tokens_used
                
                status.update(label=f"Completed in {latency:.2f}s", state="complete", expanded=False)
                
                st.session_state.gateway_payload = data
                st.session_state.gateway_error = None
                
            except requests.RequestException as exc:
                latency = time.time() - start_time
                st.session_state.last_latency = latency
                status.update(label="Request Failed", state="error", expanded=False)
                st.error(f"Gateway unreachable: {exc}")
                st.session_state.gateway_payload = None
                st.session_state.gateway_error = str(exc)
                llm_text = None
                
        if llm_text:
            st.markdown(llm_text)
            st.session_state.messages.append({"role": "assistant", "content": llm_text})
        
        st.rerun()
