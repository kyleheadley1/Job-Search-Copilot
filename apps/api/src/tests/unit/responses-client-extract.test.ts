import { describe, expect, it } from "vitest";
import {
  extractJsonTextFromOpenAiResponse,
  isOpenAiCreditsExhausted,
} from "../../services/llm/responsesClient.js";

describe("extractJsonTextFromOpenAiResponse", () => {
  it("reads top-level output_text when present", () => {
    const text = extractJsonTextFromOpenAiResponse({ output_text: '{"a":1}' });
    expect(text).toBe('{"a":1}');
  });

  it("reads nested message output_text parts when output_text is absent", () => {
    const text = extractJsonTextFromOpenAiResponse({
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: '{"whyCompany":"x"}' }],
        },
      ],
    });
    expect(text).toBe('{"whyCompany":"x"}');
  });

  it("concatenates multiple text chunks in order", () => {
    const text = extractJsonTextFromOpenAiResponse({
      output: [
        { type: "output_text", text: '{"a":' },
        { type: "output_text", text: "1}" },
      ],
    });
    expect(text).toBe('{"a":1}');
  });

  it("returns undefined for empty output", () => {
    expect(extractJsonTextFromOpenAiResponse({ output: [] })).toBeUndefined();
    expect(extractJsonTextFromOpenAiResponse({})).toBeUndefined();
  });
});

describe("isOpenAiCreditsExhausted", () => {
  it("detects quota and credit-balance error codes", () => {
    expect(isOpenAiCreditsExhausted({ fallbackUsed: true, errorCode: "insufficient_quota" })).toBe(true);
    expect(isOpenAiCreditsExhausted({ fallbackUsed: true, errorCode: "credit_balance_exhausted" })).toBe(true);
    expect(
      isOpenAiCreditsExhausted({
        fallbackUsed: true,
        errorMessage: "You exceeded your current quota, please check your plan and billing details.",
      }),
    ).toBe(true);
    expect(isOpenAiCreditsExhausted({ fallbackUsed: true, errorCode: "rate_limit_exceeded" })).toBe(false);
    expect(isOpenAiCreditsExhausted({ fallbackUsed: false })).toBe(false);
  });
});
