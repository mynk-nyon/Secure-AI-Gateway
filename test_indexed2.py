from presidio_analyzer import AnalyzerEngine
import json

analyzer = AnalyzerEngine()

text = 'The data for employee is [Name: "Mayank Shukla", ID: 123456, Email: "mayank@shukla.com"]'
analysis_results = analyzer.analyze(text=text, language='en')

# Sort by length descending to prioritize larger matches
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

# Now sort backwards for safe replacement
sorted_results = sorted(filtered_results, key=lambda x: x.start, reverse=True)
        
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
print(json.dumps(rehydration_map, indent=2))
