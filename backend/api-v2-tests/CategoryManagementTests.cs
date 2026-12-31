using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Categories;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class CategoryManagementTests
{
    public static async Task Run()
    {
        // Authorization must reject these operations before opening a database connection.
        await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer("Server=localhost;Database=NotConnected;Integrated Security=true;TrustServerCertificate=true").Options);
        var service = new CategoryService(db, new OwnershipService(db));
        foreach (var role in new[] { "Staff", "Buyer", "Anonymous" })
        {
            await Forbidden(() => service.Create(new RequestActor(1, role), new CategoryRequest("Bánh", null), default));
            await Forbidden(() => service.Update(new RequestActor(1, role), 1, new CategoryRequest("Bánh", null), default));
        }
        await Forbidden(() => service.Update(new RequestActor(1, "Seller"), 1,
            new CategoryRequest("Bánh", null, TrangThai: true), default));
        foreach (var role in new[] { "Seller", "Buyer", "Anonymous" })
            await Forbidden(() => service.Get(new RequestActor(1, role), default, includeStoreCategories: true));
        Console.WriteLine("PASS category writes reject staff/buyer/anonymous and restrict status changes to admin before database access");
    }

    private static async Task Forbidden(Func<Task> action)
    {
        try { await action(); throw new Exception("Unauthorized category mutation accepted."); }
        catch (ApiException e) when (e.Status == 403) { }
    }
}
