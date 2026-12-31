namespace StillGood.Api.V2.Exceptions;

public static class Guard
{
    public static void Require(bool condition, string message, int status = 400, string? code = null)
    {
        if (!condition)
            throw new ApiException(status, message, code);
    }
}
