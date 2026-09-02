import asyncio
from presidio_analyzer import AnalyzerEngine
from presidio_anonymizer import AnonymizerEngine

analyzer = AnalyzerEngine()
anonymizer = AnonymizerEngine()

text = 'The data for employee is [Name: "Mayank Shukla", ID: 123456, Email: "mayank@shukla.com"]'
results = analyzer.analyze(text=text, language='en')
anonymized = anonymizer.anonymize(text=text, analyzer_results=results)
print(anonymized.text)
