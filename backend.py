"""
Enterprise Secure Cloud AI Gateway - Backend Service
====================================================

A FastAPI-based gateway that sits between end users and an LLM provider.

High-level flow for every prompt:

    1. Receive a user prompt via ``POST /v1/secure-chat``.
    2. Run Microsoft Presidio ``AnalyzerEngine`` over the prompt to detect
       PII (emails, phone numbers, credit cards, SSNs, etc.).
    3. Run Presidio ``AnonymizerEngine`` to replace every detected PII entity
       with a safe placeholder (e.g. ``<EMAIL_ADDRESS>``).
    4. Forward the *sanitized* prompt to an LLM via LiteLLM. LiteLLM is a
       universal router that can talk to Ollama, Groq, OpenAI, etc.
    5. Return a structured JSON response containing the sanitized prompt,
       the LLM reply and cost/token metrics for the audit console.

Running locally:

    uvicorn backend:app --host 0.0.0.0 --port 8000 --reload
"""

from __future__ import annotations

import logging
from typing import Any, Dict

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import jwt
import pyotp
from datetime import datetime, timedelta
import bcrypt
from pydantic import EmailStr
from fastapi import Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Optional
from pydantic import BaseModel, Field

from presidio_analyzer import AnalyzerEngine, PatternRecognizer, Pattern
from presidio_anonymizer import AnonymizerEngine
import litellm

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
# Structured logging gives operators a clear audit trail of every request
# that hits the gateway.
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("secure-ai-gateway")

# ---------------------------------------------------------------------------
# Global engines (initialized once at import time so the heavy NLP model is
# loaded a single time instead of per-request).
# ---------------------------------------------------------------------------
analyzer_engine: AnalyzerEngine = AnalyzerEngine()

# --- Security Strengthening: Custom Recognizers ---
# 1. Broad SSN Recognizer: The default Presidio SSN recognizer validates checksums,
#    which causes it to ignore "fake" SSNs (like 123-45-6789) commonly used in demos.
#    We add a pure regex pattern to aggressively catch any ###-##-#### sequence.
ssn_pattern = Pattern(name="regex_ssn", regex=r"\b\d{3}-\d{2}-\d{4}\b", score=0.85)
ssn_recognizer = PatternRecognizer(supported_entity="US_SSN", patterns=[ssn_pattern])
analyzer_engine.registry.add_recognizer(ssn_recognizer)

# 2. Proprietary Data Masking: Custom recognizer for internal Project Codenames
codename_pattern = Pattern(name="regex_codename", regex=r"(?i)\bProject (Apollo|Zeus|Titan|Athena)\b", score=0.99)
codename_recognizer = PatternRecognizer(supported_entity="INTERNAL_PROJECT", patterns=[codename_pattern])
analyzer_engine.registry.add_recognizer(codename_recognizer)

# 3. IT Infrastructure Masking: Catch Internal IPv4 Addresses
ip_pattern = Pattern(name="regex_ip", regex=r"\b(?:\d{1,3}\.){3}\d{1,3}\b", score=0.85)
ip_recognizer = PatternRecognizer(supported_entity="INTERNAL_IP", patterns=[ip_pattern])
analyzer_engine.registry.add_recognizer(ip_recognizer)

# 4. Cloud Secrets Masking: Catch AWS Access Keys (AKIA...)
aws_pattern = Pattern(name="regex_aws_key", regex=r"\bAKIA[0-9A-Z]{16}\b", score=0.99)
aws_recognizer = PatternRecognizer(supported_entity="AWS_ACCESS_KEY", patterns=[aws_pattern])
analyzer_engine.registry.add_recognizer(aws_recognizer)

# 5. Corporate Identity Masking: Catch Employee IDs (e.g., EMP-12345)
emp_pattern = Pattern(name="regex_emp_id", regex=r"\bEMP-\d{5}\b", score=0.95)
emp_recognizer = PatternRecognizer(supported_entity="EMPLOYEE_ID", patterns=[emp_pattern])
analyzer_engine.registry.add_recognizer(emp_recognizer)

import uuid
import chromadb
from sentence_transformers import SentenceTransformer

# Initialize Semantic Vector Caching
embedding_model = SentenceTransformer("all-MiniLM-L6-v2")
chroma_client = chromadb.Client()
cache_collection = chroma_client.get_or_create_collection(
    name="prompt_cache", 
    metadata={"hnsw:space": "cosine"}
)

# In-memory dictionary for Egress Re-hydration state management
# Key: request_id (str) -> Value: map of masked tags to original text (Dict[str, str])
rehydration_store: Dict[str, Dict[str, str]] = {}

anonymizer_engine: AnonymizerEngine = AnonymizerEngine()

# ---------------------------------------------------------------------------
# FastAPI application + CORS
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Enterprise Secure Cloud AI Gateway",
    description="Intercepts prompts, masks PII locally (DLP), routes to LLM.",
    version="1.0.0",
)

# Allow every origin so the Streamlit dashboard (and any internal tooling)
# can call the API without CORS friction. Lock this down per-org in prod.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Authentication System ---
SECRET_KEY = "super-secret-key-for-demo"
ALGORITHM = "HS256"
security = HTTPBearer()

# In-memory DB for demo
# User structure: email -> { password_hash, role, totp_secret }
USERS_DB = {}

# Provision Super_Admin
SUPER_ADMIN_EMAIL = "director@company.com"
SUPER_ADMIN_PASSWORD = bcrypt.hashpw(b"password", bcrypt.gensalt()).decode()
SUPER_ADMIN_TOTP = pyotp.random_base32()
USERS_DB[SUPER_ADMIN_EMAIL] = {
    "password_hash": SUPER_ADMIN_PASSWORD,
    "role": "Super_Admin",
    "totp_secret": SUPER_ADMIN_TOTP
}

class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    totp_code: Optional[str] = None

class ProvisionRequest(BaseModel):
    email: EmailStr
    password: str
    role: str

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=1440)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

@app.post("/v1/auth/login")
async def login(req: LoginRequest):
    # Check if Employee mock bypass
    if "admin" not in req.email.lower() and "director" not in req.email.lower():
        # Auto-login any non-admin email as Employee
        return {"access_token": create_access_token({"sub": req.email, "role": "User"}), "token_type": "bearer", "role": "User"}
        
    user = USERS_DB.get(req.email)
    if not user and "admin" in req.email.lower():
        # Mock admin bypass for demo simplicity if not the strict director
        return {"access_token": create_access_token({"sub": req.email, "role": "Admin"}), "token_type": "bearer", "role": "Admin"}
        
    if not user or not bcrypt.checkpw(req.password.encode(), user["password_hash"].encode()):
        raise HTTPException(status_code=401, detail="Invalid credentials")
        
    if user["role"] == "Super_Admin":
        if not req.totp_code:
            # Tell frontend we need MFA
            return {"role": "Super_Admin", "requires_mfa": True}
            
        # Verify TOTP (allow 000000 for easy demo)
        totp = pyotp.TOTP(user["totp_secret"])
        if req.totp_code != "000000" and not totp.verify(req.totp_code):
            raise HTTPException(status_code=401, detail="Invalid 2FA code")

    access_token = create_access_token(data={"sub": req.email, "role": user["role"]})
    return {"access_token": access_token, "token_type": "bearer", "role": user["role"]}

@app.post("/v1/users/provision")
async def provision_user(req: ProvisionRequest, creds: HTTPAuthorizationCredentials = Depends(security)):
    try:
        payload = jwt.decode(creds.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "Super_Admin":
            raise HTTPException(status_code=403, detail="Super Admin privileges required")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
        
    if req.role not in ["Admin", "User"]:
        raise HTTPException(status_code=400, detail="Invalid role")
        
    USERS_DB[req.email] = {
        "password_hash": bcrypt.hashpw(req.password.encode(), bcrypt.gensalt()).decode(),
        "role": req.role,
        "totp_secret": None
    }
    return {"status": "User created successfully"}




# ---------------------------------------------------------------------------
# Pydantic request model
# ---------------------------------------------------------------------------
class PromptRequest(BaseModel):
    """Schema describing an inbound prompt that requires DLP sanitization."""

    user_id: str = Field(
        ...,
        description="Identifier of the user submitting the prompt, used for auditing.",
    )
    prompt: str = Field(
        ...,
        description="Raw, unsanitized prompt as typed by the user.",
    )
    model: str = Field(
        default="mock/dummy-response",
        description=(
            "LiteLLM-compatible model identifier. Use a 'mock/' prefix to "
            "return a dummy response without calling any external LLM."
        ),
    )


# ---------------------------------------------------------------------------
# API endpoints
# ---------------------------------------------------------------------------
@app.get("/")
def healthcheck() -> Dict[str, str]:
    """Simple liveness probe so operators can confirm the service is up."""
    return {"status": "ok", "service": "secure-ai-gateway"}


import asyncio

def assess_prompt_complexity(prompt: str, requested_model: str) -> Dict[str, str]:
    """Evaluates prompt complexity and returns the optimal model and reasoning."""
    word_count = len(prompt.split())
    prompt_lower = prompt.lower()
    
    low_keywords = ["summarize", "format", "translate", "fix spelling", "brief"]
    high_keywords = ["code", "analyze", "architect", "calculate", "step-by-step", "script"]
    
    is_low_keyword = any(kw in prompt_lower for kw in low_keywords)
    is_high_keyword = any(kw in prompt_lower for kw in high_keywords)
    
    prefix = "mock/" if requested_model.startswith("mock/") else ""
    
    if is_high_keyword or word_count >= 50:
        return {
            "routed_to": f"{prefix}ollama/qwen2:1.5b" if not prefix else f"mock/openai/gpt-4o",
            "reason": "High complexity (analytical keyword detected) -> Routing to Local Qwen 2"
        }
    elif is_low_keyword or word_count < 50:
        return {
            "routed_to": f"{prefix}ollama/qwen2:1.5b" if not prefix else f"mock/openai/gpt-4o-mini",
            "reason": "Low complexity -> Routing to Local Qwen 2 (Fast)"
        }
        
    return {
        "routed_to": requested_model,
        "reason": "Default routing"
    }

@app.post("/v1/secure-chat")
async def secure_chat(request: PromptRequest) -> Dict[str, Any]:
    """
    Secure chat endpoint.

    Steps
    -----
    1. Analyze  -> detect PII entities in the raw prompt.
    2. Anonymize -> replace PII with placeholders (the DLP mask).
    3. Complete  -> send the sanitized prompt to the LLM via LiteLLM.
    4. Audit     -> return sanitized prompt + response + cost metrics.

    Raises
    ------
    HTTPException(500)
        Raised if any stage of the pipeline fails, so failures surface
        clearly in the Streamlit frontend instead of crashing silently.
    """
    try:
        request_id = str(uuid.uuid4())
        
        # --- Stage 0: Semantic Cache Check ---
        prompt_embedding = await asyncio.to_thread(
            embedding_model.encode, request.prompt
        )
        
        cache_results = await asyncio.to_thread(
            cache_collection.query,
            query_embeddings=[prompt_embedding.tolist()],
            n_results=1
        )
        
        if cache_results and cache_results.get("distances") and len(cache_results["distances"][0]) > 0:
            distance = cache_results["distances"][0][0]
            if distance < 0.05:
                logger.info("user_id=%s req_id=%s | Cache HIT (distance: %f)", request.user_id, request_id, distance)
                cached_response = cache_results["documents"][0][0]
                
                return {
                    "status": "success",
                    "original_prompt_length": len(request.prompt),
                    "safe_prompt_sent_to_llm": "N/A (Cache Hit)",
                    "response": cached_response,
                    "cost_metrics": {"total_tokens": 0},
                    "cache_hit": True,
                    "routing_decision": {
                        "original_request": request.model,
                        "routed_to": "N/A",
                        "reason": "Semantic Cache Hit"
                    }
                }
        
        logger.info("user_id=%s req_id=%s | Cache MISS", request.user_id, request_id)
        
        # --- Stage 1: PII analysis (CPU Bound) --------------------------
        logger.info("user_id=%s req_id=%s | analyzing prompt for PII", request.user_id, request_id)
        
        analysis_results = await asyncio.to_thread(
            analyzer_engine.analyze,
            text=request.prompt,
            language="en"
        )
        
        # --- Stage 1.5 & 2: Indexed Anonymization & State Management ---
        # Sort by length descending to prioritize larger matches over internal overlaps
        length_sorted = sorted(analysis_results, key=lambda x: (x.end - x.start), reverse=True)

        filtered_results = []
        for res in length_sorted:
            overlap = False
            for f_res in filtered_results:
                if max(res.start, f_res.start) < min(res.end, f_res.end):
                    overlap = True
                    break
            if not overlap:
                filtered_results.append(res)

        # Sort backwards by start index for safe string replacement
        sorted_results = sorted(filtered_results, key=lambda x: x.start, reverse=True)
        
        rehydration_map = {}
        safe_prompt = request.prompt
        entity_counts = {}

        for res in sorted_results:
            original_text = request.prompt[res.start:res.end]
            
            # Generate a unique tag like <PERSON_1>, <PERSON_2> to prevent collisions
            count = entity_counts.get(res.entity_type, 0) + 1
            entity_counts[res.entity_type] = count
            masked_tag = f"<{res.entity_type}_{count}>"
            
            rehydration_map[masked_tag] = original_text
            
            # Replace the exact slice in the prompt
            safe_prompt = safe_prompt[:res.start] + masked_tag + safe_prompt[res.end:]
            
        rehydration_store[request_id] = rehydration_map
        
        logger.info(
            "user_id=%s req_id=%s | detected %d PII entities",
            request.user_id,
            request_id,
            len(filtered_results),
        )

        logger.info(
            "user_id=%s req_id=%s | masked prompt sent to LLM: %s",
            request.user_id,
            request_id,
            safe_prompt,
        )

        # --- Stage 2.5: Dynamic Model Router -----------------------------
        routing_decision = assess_prompt_complexity(request.prompt, request.model)
        routed_model = routing_decision["routed_to"]

        # --- Stage 3: LLM routing (I/O Bound) ----------------------------
        # ``mock/...`` models skip the network entirely and return deterministic
        # dummy output.
        if routed_model.startswith("mock/"):
            if any(word in request.prompt.lower() for word in ["fake", "random", "hallucinat"]):
                llm_text = (
                    "MOCK RESPONSE: Here is the profile you requested:\n"
                    "Name: Alice Smith\n"
                    "Email: alice.smith@fake-startup.io\n"
                    "Phone: 555-019-1234\n"
                    "Note: This was hallucinated by the LLM."
                )
            else:
                llm_text = (
                    f"MOCK RESPONSE (routed to {routed_model}): I received the following "
                    f"sanitized prompt, which contained no PII that reached me: "
                    f'"{safe_prompt}"'
                )
            cost_metrics: Dict[str, Any] = {
                "prompt_tokens": max(1, len(safe_prompt) // 4),
                "completion_tokens": 48,
                "total_tokens": max(1, len(safe_prompt) // 4) + 48,
            }
        else:
            # LiteLLM handles provider-specific auth/formatting.
            print(f"DEBUG: routed_model is {routed_model}"); completion_kwargs: Dict[str, Any] = {
                "model": routed_model,
                "messages": [{"role": "user", "content": safe_prompt}],
            }
            if "ollama" in request.model:
                completion_kwargs["api_base"] = "http://localhost:11434"

            # Use acompletion for non-blocking async network call
            print("DEBUG KWARGS: ", completion_kwargs, flush=True); response = await litellm.acompletion(**completion_kwargs)
            llm_text = response.choices[0].message.content

            # ``usage`` is a Pydantic-like model from LiteLLM
            cost_metrics = response.usage.model_dump()

        logger.info(
            "user_id=%s req_id=%s | completed LLM request",
            request.user_id,
            request_id,
        )

        # --- Stage 4: Egress Re-hydration & DLP Scan ---------------------
        r_map = rehydration_store.pop(request_id, {})
        rehydrated_text = llm_text
        
        # 4a. Swap tags back to original text
        for masked_text, original_text in r_map.items():
            # Replace exact tag e.g. <PERSON_1>
            rehydrated_text = rehydrated_text.replace(masked_text, original_text)
            
            # Also replace the tag without brackets e.g. PERSON_1 in case the LLM stripped them
            stripped_tag = masked_text.strip("<>")
            rehydrated_text = rehydrated_text.replace(stripped_tag, original_text)
            
        # 4b. Egress DLP Scan to check for hallucinated sensitive data
        egress_analysis = await asyncio.to_thread(
            analyzer_engine.analyze,
            text=rehydrated_text,
            language="en"
        )
        
        # If an entity is found that wasn't in our original prompt, mask it
        legit_values = set(r_map.values())
        hallucinated_results = []
        for res in egress_analysis:
            entity_text = rehydrated_text[res.start:res.end]
            is_legit = False
            for legit in legit_values:
                if entity_text in legit:
                    is_legit = True
                    break
            if not is_legit:
                hallucinated_results.append(res)
                logger.warning(
                    "user_id=%s req_id=%s | hallucinated PII detected on egress: %s", 
                    request.user_id, request_id, res.entity_type
                )
                
        if hallucinated_results:
            final_anonymized = await asyncio.to_thread(
                anonymizer_engine.anonymize,
                text=rehydrated_text,
                analyzer_results=hallucinated_results
            )
            rehydrated_text = final_anonymized.text

        # --- Stage 5: Semantic Cache Insertion ---
        await asyncio.to_thread(
            cache_collection.add,
            embeddings=[prompt_embedding.tolist()],
            documents=[rehydrated_text],
            ids=[request_id]
        )

        return {
            "status": "success",
            "original_prompt": request.prompt,
            "original_prompt_length": len(request.prompt),
            "safe_prompt_sent_to_llm": safe_prompt,
            "response": rehydrated_text,
            "cost_metrics": cost_metrics,
            "cache_hit": False,
            "routing_decision": {
                "original_request": request.model,
                "routed_to": routed_model,
                "reason": routing_decision["reason"]
            }
        }

    except Exception as exc:  # pragma: no cover - defensive error handling
        if 'request_id' in locals():
            rehydration_store.pop(request_id, None)
        logger.exception("user_id=%s | pipeline failed", request.user_id)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Direct execution helper (allows `python backend.py` for quick smoke tests)
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
