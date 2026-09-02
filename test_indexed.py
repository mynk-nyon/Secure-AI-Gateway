import asyncio
from presidio_analyzer import AnalyzerEngine

analyzer = AnalyzerEngine()

text = 'The data for employee is [Name: "Mayank Shukla", ID: 123456, Email: "mayank@shukla.com"]'
analysis_results = analyzer.analyze(text=text, language='en')

sorted_results = sorted(analysis_results, key=lambda x: x.start, reverse=True)
        
rehydration_map = {}
safe_prompt = text
entity_counts = {}

for res in sorted_results:
    original_text = text[res.start:res.end]
    count = entity_counts.get(res.entity_type, 0) + 1
    entity_counts[res.entity_type] = count
    masked_tag = f"<{res.entity_type}_{count}>"
    rehydration_map[masked_tag] = original_text
    safe_prompt = safe_prompt[:res.start] + masked_tag + safe_prompt[res.end:]

print(safe_prompt)
print(rehydration_map)
