using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Middleware;

public sealed class ExceptionMiddleware(RequestDelegate next, ILogger<ExceptionMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (ApiException exception)
        {
            if (exception.Status >= 500)
            {
                // Code is arbitrary input: only emit a reviewed, fixed reason; never its raw value.
                var safeCode = exception.Code is "ILLEGAL_TRANSITION" ? "ILLEGAL_TRANSITION" : null;
                logger.LogError("API request failure: {StatusCode}, {ErrorCode}, {TraceIdentifier}",
                    exception.Status, safeCode, context.TraceIdentifier);
            }
            context.Response.StatusCode = exception.Status;
            if (exception.RetryAfterSeconds is int retryAfter)
                context.Response.Headers.RetryAfter = retryAfter.ToString(System.Globalization.CultureInfo.InvariantCulture);
            await context.Response.WriteAsJsonAsync(new
            {
                message = exception.Message,
                code = exception.Code,
                details = exception.Details,
                retryAfterSeconds = exception.RetryAfterSeconds
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            context.Response.StatusCode = 409;
            await context.Response.WriteAsJsonAsync(new
            {
                message = "Dữ liệu đã thay đổi. Vui lòng tải lại và thử lại."
            });
        }
        catch (DbUpdateException exception)
        {
            logger.LogWarning(exception, "Database write rejected");
            context.Response.StatusCode = 409;
            await context.Response.WriteAsJsonAsync(new
            {
                message = "Dữ liệu trùng hoặc không đáp ứng ràng buộc database."
            });
        }
        // SQL Server picked this request as the deadlock victim and already rolled it back, so it is safe
        // for the client to simply try again; a plain 500 would look like a bug in the order itself.
        catch (Exception exception) when (IsDeadlockVictim(exception))
        {
            logger.LogWarning(exception, "Deadlock victim");
            context.Response.StatusCode = 409;
            await context.Response.WriteAsJsonAsync(new
            {
                message = "Hệ thống đang bận xử lý đơn khác. Vui lòng thử lại."
            });
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "Unhandled request failure");
            context.Response.StatusCode = 500;
            await context.Response.WriteAsJsonAsync(new
            {
                message = "Lỗi xử lý. Kiểm tra log máy chủ.",
                traceId = context.TraceIdentifier
            });
        }
    }

    private static bool IsDeadlockVictim(Exception exception)
    {
        for (var e = exception; e != null; e = e.InnerException)
            if (e is Microsoft.Data.SqlClient.SqlException sql && sql.Number == 1205)
                return true;
        return false;
    }
}
