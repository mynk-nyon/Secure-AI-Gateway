def assess_prompt_complexity(prompt: str, requested_model: str):
    word_count = len(prompt.split())
    prompt_lower = prompt.lower()
    low_keywords = ["summarize", "format", "translate", "fix spelling", "brief"]
    high_keywords = ["code", "analyze", "architect", "calculate", "step-by-step", "script"]
    is_low_keyword = any(kw in prompt_lower for kw in low_keywords)
    is_high_keyword = any(kw in prompt_lower for kw in high_keywords)
    
    prefix = "mock/" if requested_model.startswith("mock/") else ""
    
    if is_high_keyword or word_count >= 50:
        return {
            "routed_to": f"{prefix}ollama/llama3" if not prefix else f"mock/openai/gpt-4o",
            "reason": "High complexity (analytical keyword detected) -> Routing to Local Llama 3"
        }
    elif is_low_keyword or word_count < 50:
        return {
            "routed_to": f"{prefix}ollama/llama3" if not prefix else f"mock/openai/gpt-4o-mini",
            "reason": "Low complexity -> Routing to Local Llama 3 (Fast)"
        }
        
    return {
        "routed_to": requested_model,
        "reason": "Default routing"
    }

print("ollama/llama3 ->", assess_prompt_complexity("Hello how are you?", "ollama/llama3"))
print("mock/dummy-response ->", assess_prompt_complexity("Hello how are you?", "mock/dummy-response"))
print("openai/gpt-4o-mini ->", assess_prompt_complexity("Hello how are you?", "openai/gpt-4o-mini"))
