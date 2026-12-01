import { QuoteRepository, ReviewRepository } from "./contracts.js";
import { PlatformError, PLATFORM_ERROR_CODES } from "./errors.js";

const unavailable = (message) => { throw new PlatformError(PLATFORM_ERROR_CODES.NOT_CONFIGURED, message); };

export class UnavailableCloudReviewRepository extends ReviewRepository {
  get support() { return { available: false, message: "Cloud review and approval records are not enabled yet. Browser-local reviews are not cloud approvals." }; }
  async listSubmissions() { return unavailable(this.support.message); }
  async createSubmission() { return unavailable(this.support.message); }
  async transitionSubmission() { return unavailable(this.support.message); }
}

export class UnavailableCloudQuoteRepository extends QuoteRepository {
  get support() { return { available: false, message: "Cloud quote records are not enabled yet. Feasibility estimates do not create a durable issued contract." }; }
  async recordDesignRevision() { return unavailable(this.support.message); }
  async createDraft() { return unavailable(this.support.message); }
  async issueQuote() { return unavailable(this.support.message); }
  async create() { return unavailable(this.support.message); }
  async listQuotes() { return unavailable(this.support.message); }
  async getQuote() { return unavailable(this.support.message); }
}

export function repositorySupport(repository) {
  try {
    const support = repository?.support;
    return { available: support?.available === true, message: typeof support?.message === "string" ? support.message : "This workflow is not enabled by the current provider." };
  } catch {
    return { available: false, message: "This workflow is not enabled by the current provider." };
  }
}
