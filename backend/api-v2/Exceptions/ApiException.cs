namespace StillGood.Api.V2.Exceptions;

public sealed class ApiException(int status, string message, string? code = null) : Exception(message)
{
    public int Status { get; } = status;
    // Stable machine-readable reason ("ILLEGAL_TRANSITION", "ALREADY_CLAIMED"...) for clients that branch on it.
    public string? Code { get; } = code;
    public object? Details { get; init; }
    // For "try again in N seconds" conflicts (e.g. MOMO_INITIATING); sent to the client as retryAfterSeconds and Retry-After.
    public int? RetryAfterSeconds { get; init; }
}
