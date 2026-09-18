# 🛡️ Enterprise Secure AI Gateway

![Enterprise Secure AI Gateway Architecture](assets/custom_banner.png)

![License](https://img.shields.io/badge/license-GPLv3-blue.svg)
![Python](https://img.shields.io/badge/python-3.11%2B-blue)
![Next.js](https://img.shields.io/badge/Next.js-14-black)
![Security](https://img.shields.io/badge/Security-Zero_Trust-red)

An enterprise-grade middleware gateway that acts as a secure firewall between your employees and external Large Language Models (LLMs) like OpenAI, Anthropic, and local Ollama deployments. 

Built for Fortune 500 security standards, it prevents sensitive data leaks (PII/AWS Keys), intercepts AI hallucinations, caches semantic queries to save API costs, and dynamically routes prompts to the cheapest capable model.

## ✨ Core Features

*   **Zero-Trust Data Loss Prevention (DLP)**: Intercepts outgoing prompts and uses Microsoft Presidio + Custom Regex to mask PII (SSNs, Emails) and proprietary secrets (AWS Keys, Internal IPs) before they ever leave your network.
*   **Egress Anti-Hallucination Scanner**: Scans the AI's response on the way back to the user. If the AI hallucinates fake sensitive data that wasn't in the original prompt, the gateway automatically redacts it.
*   **Semantic Vector Caching**: Uses local ChromaDB and Sentence-Transformers (`all-MiniLM-L6-v2`) to cache responses based on meaning, not just exact text. Reduces API costs to $0.00 and latency to <15ms for frequent queries.
*   **Dynamic FinOps Router**: Evaluates prompt complexity in milliseconds. Routes simple requests (e.g., "fix my spelling") to cheap/local models (Llama 3, GPT-4o-mini) and reserves flagship models (Claude 3.5 Sonnet, GPT-4o) only for complex architectural tasks.
*   **Universal AI Compatibility**: Powered by LiteLLM, allowing instant switching between 100+ LLM providers with zero code changes.
*   **Admin Audit Dashboard**: A sleek, Sakana-themed Next.js interface providing real-time visibility into intercepted PII, cache hit rates, and FinOps savings.

## 🚀 Quick Start

### 1. Prerequisites
- Python 3.11+
- Node.js 18+ (for Next.js frontend)
- (Optional) [Ollama](https://ollama.com/) running locally for $0-cost routing.

### 2. Installation
Clone the repository and install the backend dependencies:
```bash
git clone https://github.com/mynk-nyon/Secure-AI-Gateway.git
cd Secure-AI-Gateway
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Install the frontend dependencies:
```bash
cd frontend-next
npm install
cd ..
```

### 3. Launch the Gateway
We have provided a unified startup script to launch both the FastAPI middleware and the Next.js frontend concurrently:
```bash
./start_demo.sh
```

Navigate to **http://localhost:3000** to access the Enterprise AI Assistant and Admin Sandbox.

## 🧠 How the DLP Pipeline Works

The Gateway processes every chat through a strict 6-stage async pipeline:

1.  **Ingress Semantic Check**: Encodes the prompt into a vector and checks ChromaDB for a semantic match (Cosine distance < 0.05).
2.  **DLP Analysis**: Microsoft Presidio NLP scans the text for sensitive entities.
3.  **Indexed Anonymization**: Generates stateful, collision-proof tags (e.g., `<PERSON_1>`, `<AWS_ACCESS_KEY_1>`) and safely swaps them into the prompt.
4.  **FinOps Routing**: `assess_prompt_complexity` intercepts the UI's requested model and downgrades it if the prompt is simple.
5.  **Egress Re-hydration**: The AI's response is intercepted, and the Gateway perfectly swaps the original sensitive data back into the text.
6.  **Egress Hallucination Scan**: The final string is checked to ensure no new, hallucinated PII was introduced by the LLM.

## 🔌 Connecting Local Models (Ollama)

The backend is natively configured to route to completely air-gapped local models via Ollama. 

1. Install Ollama: `curl -fsSL https://ollama.com/install.sh | sh`
2. Pull a model: `ollama run llama3`
3. Update `frontend-next/src/app/page.tsx` to request `model: 'ollama/llama3'`. 
4. The Gateway will instantly bypass OpenAI/Anthropic entirely and run the enterprise DLP pipeline against your local machine.

## 🏗️ Future Enterprise Roadmap

- **Corporate SSO / SAML Integration**: Direct RBAC integration with Okta / Microsoft Entra ID.
- **Active Prompt Injection Defense**: Integration with Meta LlamaGuard to prevent malicious employee "jailbreaks".
- **Multi-Modal DLP (OCR)**: AWS Textract integration to mask PII inside uploaded PDFs and images before sending to Vision models.
- **Persistent PostgreSQL Audit DB**: Migrate from in-memory trace logging to a compliant pgvector database.

## 🤝 Contributing
Contributions are welcome. Please ensure any new DLP recognizers are thoroughly tested for edge-case collisions before opening a PR.

## 📜 License
GNU General Public License v3.0. See [LICENSE](LICENSE) for details.
