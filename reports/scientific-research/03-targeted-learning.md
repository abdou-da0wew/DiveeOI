# Targeted Learning: Retrieval Science, Grounding, Multilingual Evidence, and Evaluation

## 1. Abstract

Targeted Learning (TL) is DiveeOI's retrieval-augmented learning subsystem. It ingests learning material, normalizes and chunks documents, stores lexical and dense representations, retrieves candidate passages, fuses rankings, and supplies evidence to an LLM session. It also supports book-specific tools, student-model selection, and post-answer grounding checks.

The scientific foundation is sound: dense semantic retrieval can find paraphrases, lexical retrieval can preserve exact terminology, and rank fusion can combine complementary rankings. BGE-M3 is relevant because its research describes multilingual, multi-functionality, and multi-granularity embeddings. However, a model's published capabilities must not be confused with the subset actually used by DiveeOI. The inspected implementation combines SQLite FTS5/BM25 with dense retrieval and RRF; that is not automatically the same as using all BGE-M3 dense, sparse, and multi-vector outputs.

The main evidence gap is the absence of a reproducible, labelled query corpus with retrieval-quality metrics. Package tests verify implementation behavior, not whether the correct textbook evidence is retrieved or whether every generated claim is supported.

## 2. Retrieval-augmented generation: scientific basis

A retrieval-augmented system separates knowledge access from language generation:

1. The user asks a question.
2. The query is normalized and encoded.
3. Candidate passages are retrieved from a document collection.
4. Candidates are ranked, filtered, and expanded with relevant context.
5. The language model receives evidence and generates an answer.
6. Citations and answer-grounding checks are applied.

The separation makes knowledge refresh and source attribution easier than storing all reference material in model weights. It does not guarantee factuality. A RAG system can fail because it retrieves the wrong passage, retrieves too much irrelevant context, omits a needed passage, misinterprets a correct passage, or cites evidence that does not support the associated claim.

## 3. Lexical and dense retrieval

### 3.1 Lexical retrieval

DiveeOI uses SQLite FTS5/BM25 for lexical retrieval. Lexical search is strong when a query contains exact names, technical terms, formulas, identifiers, or rare words. It can struggle with paraphrases, morphological variation, spelling variation, and cross-language equivalence.

BM25 ranks documents using term frequency, inverse document frequency, and document-length normalization. It is a strong baseline and remains useful even when dense embeddings are available.

### 3.2 Dense retrieval

Dense retrieval maps a query and passage into vector representations. Similarity in the embedding space is used to rank semantically related text. This can find passages that express the same idea using different wording.

The inspected TL architecture uses BGE-M3 as a teacher embedding model with 1024-dimensional embeddings. The BGE-M3 paper describes support for more than 100 languages, dense/sparse/multi-vector retrieval, and inputs up to 8192 tokens [R1]. These are properties of the model family, not a guarantee that every retrieval mode is enabled in the current DiveeOI pipeline.

### 3.3 Arabic normalization

Arabic text creates specific retrieval challenges:

- Alef variants and hamza forms.
- Diacritics and tatweel.
- Arabic versus Persian/Urdu character variants.
- Clitic attachment and morphological variation.
- Egyptian colloquial wording versus Modern Standard Arabic.
- Arabic/English code-switching and Latin transliteration.

Normalization can improve recall by mapping equivalent forms to a shared representation. It can also erase distinctions if applied too aggressively. A proper evaluation should preserve original text for display and citation while using a normalized representation for matching.

## 4. Hybrid retrieval and Reciprocal Rank Fusion

TL combines lexical and dense retrieval, then fuses rankings using Reciprocal Rank Fusion (RRF). For a document (d), RRF is:

[
RRF(d)=sum_{r in R}rac{1}{k+rank_r(d)}
]

where (R) is the set of ranked result lists and (k) is a smoothing constant. The original SIGIR 2009 paper found that RRF consistently improved over individual retrieval rankings and compared favorably with other fusion methods in its experiments [R2].

RRF is useful because it combines ranks without requiring raw BM25 and cosine-similarity scores to share the same numeric scale. It is not universally optimal: the value of fusion depends on whether the retrieval channels make complementary errors and whether their top-ranked results are relevant.

A strong ablation must compare:

- FTS5/BM25 only.
- Dense teacher only.
- Dense student only.
- Hybrid RRF.
- Hybrid RRF plus any reranking stage.
- Hybrid retrieval with and without parent-context expansion.

## 5. Hierarchical chunking and context construction

The TL ingestion pipeline supports PDF, DOCX, and text; OCR for scanned PDFs; Arabic normalization; hierarchical chunking; and resumable ingestion. Hierarchical chunking attempts to preserve both passage-level precision and larger document context.

Small chunks can improve retrieval precision but may omit definitions, assumptions, or references located nearby. Large chunks can preserve context but increase irrelevant tokens and dilute ranking. Parent expansion is one way to retrieve a precise child chunk and then include its surrounding section.

The chunking experiment should vary chunk size, overlap, parent expansion, and document structure. Measure retrieval recall, context precision, prompt token count, and generation faithfulness. Do not optimize only for Recall@k if it causes the generator to receive an unnecessarily large context.

## 6. Student encoder and model deployment

The repository has a student query-encoder path intended to reduce the cost of query embedding. A student model can reduce memory and latency, but it must preserve enough retrieval quality for the target domain.

A valid teacher/student comparison needs the same corpus, same query set, same normalization, same vector dimensions or a documented projection, and the same ranking/evaluation protocol. Report:

- Recall@k and MRR change.
- Query latency p50/p95.
- Model load time.
- Resident memory.
- CPU/GPU utilization.
- Quantization and model artifact size.

### Current integration findings

**TL-SCI-01: Student artifact path mismatch.** The query encoder expects a `divee-query-student` installation under the configured TL model directory. The artifact inspected in the prior audit was `student-v3b-runtime` under a separate artifact repository, and the expected runtime subdirectory was absent. The runtime may therefore fall back to the teacher encoder.

**TL-SCI-02: Book search bypasses the selected encoder path.** The normal learning turn uses `prepareQueryEncoder()`, while `book_search` directly calls the teacher `embed()` path and uses separate thresholds. This can produce different retrieval behavior and unnecessary teacher-model initialization.

**TL-SCI-03: Threshold drift.** Effective defaults were observed as `minDenseScore=0.5` and `minFusedScore=0.1`, while turn-path fallback assumptions referenced `0.7` and `0.030`. Because defaults are already populated, the fallback literals do not become active. The quality effect is unknown until measured.

## 7. Grounding and citation science

A citation is useful only if the cited evidence supports the claim. A structural check that verifies a chunk ID exists is not equivalent to semantic entailment.

RAGAS proposes separate evaluation dimensions such as context precision, context recall, answer relevance, and faithfulness [R3]. ARES similarly evaluates context relevance, answer faithfulness, and answer relevance, and uses a small human-labelled sample to calibrate automated judges through prediction-powered inference [R4].

These methods are useful evaluation tools, but automated LLM judges can be biased or wrong. They should be calibrated against human annotation and should not be treated as ground truth.

### Current grounding limitations

- The inspected post-answer verifier checks citation/chunk existence and some numeric claims.
- The integration does not provide quoted evidence spans sufficient for meaningful quote-to-source matching.
- The verifier does not semantically prove every factual claim.
- Citation requirements are conditional on answer length in the inspected path.
- Verifier/import/database failures can return a verified-success-like outcome, which is a fail-open behavior.
- Default grounding mode is `flag`, not automatic retry.

These behaviors make the current verifier closer to an evidence-integrity/consistency check than a full factuality proof.

## 8. Authorization is part of retrieval correctness

The book tools accept resource identifiers. The prior source audit found that `book_search` accepts caller-provided book IDs, and `book_read_section`, `book_outline`, and `book_find_term` accept book IDs without one shared, evident session-attachment authorization gate.

This is not only a security issue. It affects experimental validity: a retrieval result is not correct if it comes from a document the current session was not authorized to access.

The correct policy is to derive the authenticated session from trusted server context and intersect every requested book ID with the session's attached-book set. Apply this to every book tool, not just search.

## 9. Scientific evaluation plan

### Dataset construction

Build a labelled set of at least 300 queries for an initial study, then expand to 500–1,000 for a more stable evaluation. Stratify by:

- Arabic Modern Standard Arabic.
- Egyptian Arabic.
- English.
- Arabic/English mixed queries.
- Exact term lookup.
- Definition questions.
- Multi-hop questions.
- Formula/numeric questions.
- Questions requiring a specific section or table.
- Unanswerable questions.

For every query, annotate relevant passage IDs, acceptable evidence spans, answerability, expected answer facts, and source-book authorization scope. Use separate development and held-out test sets.

### Retrieval metrics

- **Recall@k:** proportion of queries for which at least one relevant passage appears in the top (k).
- **MRR@k:** reciprocal rank of the first relevant result, averaged over queries.
- **nDCG@k:** ranking quality with graded relevance.
- **Context precision:** fraction of retrieved context judged relevant.
- **Context recall:** fraction of required evidence represented in retrieved context.
- **Latency:** p50 and p95 query and retrieval time.
- **Resource cost:** model memory and CPU time per query.

### Generation metrics

- Claim-level faithfulness to retrieved evidence.
- Answer correctness against human-reviewed references.
- Citation precision and citation completeness.
- Unsupported-claim rate.
- Correct abstention on unanswerable questions.
- Token count and end-to-end latency.

Run both automated metrics and blinded human review. Report agreement between human and automated evaluators.

## 10. Findings and scientific status

| Claim | Evidence status |
|---|---|
| TL combines lexical and dense retrieval | Confirmed in source architecture |
| RRF is a scientifically established fusion method | Supported by SIGIR 2009 literature |
| BGE-M3 is multilingual and multi-functionality | Supported by model paper |
| Current TL achieves high retrieval recall | Not established; no labelled benchmark result found |
| Student model is reliably loaded in packaged runtime | Not established; artifact path mismatch identified |
| Citations prove every factual claim | Not established; verifier limitations identified |
| Book tools enforce session-level resource authorization | Not established; source gap identified |

## 11. Conclusion

Targeted Learning uses a well-motivated retrieval architecture. Hybrid lexical/dense retrieval is appropriate for technical and multilingual learning material, and RRF has a published empirical basis. BGE-M3 is a reasonable multilingual teacher model. However, the quality of the complete system depends on consistent model selection, threshold calibration, chunk construction, retrieval ranking, claim-level grounding, and book-level authorization.

**Scientific status:** architecture established; retrieval quality, student-model benefit, and end-to-end factuality remain unmeasured on a representative labelled dataset.
