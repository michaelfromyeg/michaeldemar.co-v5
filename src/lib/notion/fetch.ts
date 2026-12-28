// src/lib/notion/fetch.ts
interface RetryOptions {
  maxRetries?: number
  timeout?: number
  // Extra request headers, e.g. Authorization. Prefer these over query
  // parameters for credentials: the URL is logged on retries, headers are not.
  headers?: Record<string, string>
  backoff?: {
    initial: number
    max: number
    factor: number
  }
}

const defaultOptions: RetryOptions = {
  maxRetries: 3,
  timeout: 30000, // 30 seconds
  backoff: {
    initial: 1000, // Start with 1 second
    max: 10000, // Max 10 seconds
    factor: 2, // Double the delay each time
  },
}

// Notion serves uploaded files as AWS presigned S3 URLs. Their X-Amz-*
// parameters (signature, temporary session token) are credentials, so they
// must never reach logs (Vercel build logs are visible to the whole team) or
// generated data. Other query parameters are kept: they're often needed for
// the URL to work (e.g. Unsplash sizing).
export function redactUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  const signingParams = [...parsed.searchParams.keys()].filter((key) =>
    key.toLowerCase().startsWith('x-amz-')
  )
  if (signingParams.length === 0) return url
  for (const key of signingParams) parsed.searchParams.delete(key)
  return parsed.toString()
}

export class FetchError extends Error {
  constructor(
    message: string,
    public response?: Response,
    public attempt?: number,
    public cause?: Error
  ) {
    super(message)
    this.name = 'FetchError'
  }
}

export async function fetchWithRetry(
  url: string,
  options?: RetryOptions
): Promise<Response> {
  const opts = { ...defaultOptions, ...options }
  let lastError: Error | undefined

  for (let attempt = 1; attempt <= opts.maxRetries!; attempt++) {
    // Bound time-to-response (headers) only; clear the timer once fetch()
    // resolves so a slow body read in fetchBuffer isn't aborted mid-download.
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), opts.timeout)

    try {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; MichaelDemarcoBot/1.0)',
            ...opts.headers,
          },
        })

        if (!response.ok) {
          throw new FetchError(
            `HTTP error! status: ${response.status}`,
            response,
            attempt
          )
        }

        return response
      } finally {
        clearTimeout(timeout)
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))

      // Don't retry if we've hit the max attempts
      if (attempt === opts.maxRetries) {
        break
      }

      // Calculate backoff delay
      const delay = Math.min(
        opts.backoff!.initial * Math.pow(opts.backoff!.factor, attempt - 1),
        opts.backoff!.max
      )

      console.warn(
        `Fetch attempt ${attempt} failed for ${redactUrl(url)}. Retrying in ${delay}ms...`,
        lastError.message
      )

      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }

  throw new FetchError(
    `Failed to fetch ${redactUrl(url)} after ${opts.maxRetries} attempts`,
    undefined,
    opts.maxRetries,
    lastError
  )
}

// The HTTP status of the last attempt, when fetchWithRetry gave up because the
// server kept answering with an error; undefined for network failures.
export function lastStatus(error: FetchError): number | undefined {
  return error.cause instanceof FetchError
    ? error.cause.response?.status
    : undefined
}

// True when a failed fetch is a passing condition that a later build can ride
// out: the server could not be reached, or its last answer was a server error,
// a timeout or a rate limit. Other statuses (a wrong ID, a revoked token) will
// not fix themselves.
export function isPassingFailure(error: unknown): error is FetchError {
  if (!(error instanceof FetchError)) return false
  const status = lastStatus(error)
  return (
    status === undefined || status >= 500 || status === 408 || status === 429
  )
}

export async function fetchBuffer(
  url: string,
  options?: RetryOptions
): Promise<Buffer> {
  const response = await fetchWithRetry(url, options)
  return Buffer.from(await response.arrayBuffer())
}
