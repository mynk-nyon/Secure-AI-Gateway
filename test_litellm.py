import asyncio
import litellm

async def main():
    try:
        response = await litellm.acompletion(
            model="ollama/llama3",
            messages=[{"role": "user", "content": "hello"}],
            api_base="http://localhost:11434"
        )
        print(response)
    except Exception as e:
        print(f"ERROR: {type(e).__name__} - {e}")

asyncio.run(main())
