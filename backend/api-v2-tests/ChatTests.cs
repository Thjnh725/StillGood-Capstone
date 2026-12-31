using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

// Real ChatService/SQL Server integration in a disposable, uniquely named LOCAL database.
// No environment connection string, user-secrets, app workers, payment or carrier services.
internal static class ChatTests
{
    public static async Task Run(bool live = false)
    {
        var database = "StillGoodChatTest_" + Guid.NewGuid().ToString("N");
        var masterString = "Server=localhost;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=10;Pooling=False";
        await using var master = new SqlConnection(masterString);
        await master.OpenAsync();
        await using (var create = new SqlCommand($"CREATE DATABASE [{database}]", master)) await create.ExecuteNonQueryAsync();
        var count = 0;
        void Check(bool ok, string name) { if (!ok) throw new Exception(name); count++; Console.WriteLine("PASS " + name); }
        async Task Denied(Func<Task> action, int status, string name)
        {
            try { await action(); throw new Exception("Expected rejection: " + name); }
            catch (ApiException e) { Check(e.Status == status, name); }
        }
        try
        {
            var connectionString = new SqlConnectionStringBuilder(masterString) { InitialCatalog = database }.ConnectionString;
            await using (var sql = new SqlConnection(connectionString))
            {
                await sql.OpenAsync();
                const string ddl = """
                    CREATE TABLE dbo.NguoiMua(MaNguoiMua int PRIMARY KEY, HoVaTen nvarchar(100));
                    CREATE TABLE dbo.CuaHang(MaCuaHang int PRIMARY KEY, MaNguoiBan int NOT NULL, TenCuaHang nvarchar(150), HinhAnh nvarchar(500), TrangThaiXetDuyet varchar(30), TrangThaiHoatDong varchar(30));
                    CREATE TABLE dbo.CuocTroChuyen(MaCuocTroChuyen int IDENTITY PRIMARY KEY, MaNguoiMua int NOT NULL, MaCuaHang int NOT NULL, CreatedAt datetime2(0) NOT NULL, UpdatedAt datetime2(0) NOT NULL, CONSTRAINT UQ_ChatTest UNIQUE(MaNguoiMua,MaCuaHang));
                    CREATE TABLE dbo.TinNhan(MaTinNhan int IDENTITY PRIMARY KEY, MaCuocTroChuyen int NOT NULL, NguoiGuiLoai nvarchar(10) NOT NULL, NguoiGuiId int NOT NULL, NoiDung nvarchar(2000) NOT NULL, DaDoc bit NOT NULL, ThoiGian datetime2(0) NOT NULL);
                    INSERT dbo.NguoiMua VALUES(1,N'Test Buyer'),(3,N'Other Buyer');
                    INSERT dbo.CuaHang VALUES(9,2,N'Test Store',NULL,'APPROVED','ACTIVE');
                    """;
                await using var command = new SqlCommand(ddl, sql);
                await command.ExecuteNonQueryAsync();
            }
            if (live) { await ChatLiveHost.Run(connectionString); return; }
            await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(connectionString).Options);
            var service = new ChatService(db);
            var buyer = new RequestActor(1, "Buyer"); var seller = new RequestActor(2, "Seller");
            var ct = CancellationToken.None;
            var started = JsonSerializer.SerializeToElement(await service.StartOrGet(buyer, 9, ct));
            var id = started.GetProperty("MaCuocTroChuyen").GetInt32();
            Check(id > 0, "buyer starts isolated conversation");
            var again = JsonSerializer.SerializeToElement(await service.StartOrGet(buyer, 9, ct));
            Check(again.GetProperty("MaCuocTroChuyen").GetInt32() == id, "start reuses buyer/store conversation");
            await Denied(async () => { await service.EnsureAccess(new RequestActor(3,"Buyer"),id,ct); },403,"other buyer denied");
            await Denied(async () => { await service.EnsureAccess(new RequestActor(4,"Seller"),id,ct); },403,"other store owner denied");
            await Denied(async () => { await service.EnsureAccess(new RequestActor(1,"Admin"),id,ct); },403,"admin cannot access private chat");
            await Denied(async () => { await service.SaveMessage(new RequestActor(3,"Buyer"),id,"unauthorized",ct); },403,"unauthorized send denied");
            await Denied(async () => { await service.SaveMessage(buyer,id,"  \n",ct); },400,"empty message rejected");
            await Denied(async () => { await service.SaveMessage(buyer,id,new string('x',2001),ct); },400,"overlong message rejected");
            var sent = await service.SaveMessage(buyer,id," buyer message ",ct);
            Check(sent.Message.NguoiGuiLoai == "BUYER" && sent.Message.NguoiGuiId == 1 && sent.Message.NoiDung == "buyer message", "buyer identity from actor and content normalized");
            var reply = await service.SaveMessage(seller,id,"seller reply",ct);
            Check(reply.Message.NguoiGuiLoai == "SELLER" && reply.Message.NguoiGuiId == 2 && reply.BuyerId == 1 && reply.SellerId == 2, "seller reply and hub participant routing");
            var rows = JsonSerializer.SerializeToElement(await service.Conversations(seller,null,ct));
            Check(rows[0].GetProperty("UnreadCount").GetInt32() == 1,"seller unread excludes own message");
            await service.MarkRead(seller,id,ct);
            rows = JsonSerializer.SerializeToElement(await service.Conversations(seller,null,ct));
            Check(rows[0].GetProperty("UnreadCount").GetInt32() == 0,"seller marks buyer message read");
            for (var i=0;i<63;i++) await service.SaveMessage(buyer,id,"history " + i,ct);
            var latest = JsonSerializer.SerializeToElement(await service.Messages(seller,id,null,ct));
            var messages = latest.GetProperty("messages");
            Check(messages.GetArrayLength() == 30 && latest.GetProperty("hasMore").GetBoolean(),"latest page has 30 messages and hasMore");
            var before = messages[0].GetProperty("MaTinNhan").GetInt32();
            var older = JsonSerializer.SerializeToElement(await service.Messages(seller,id,before,ct));
            Check(older.GetProperty("messages").EnumerateArray().All(m => m.GetProperty("MaTinNhan").GetInt32() < before),"older cursor has no overlap");
            var first = JsonSerializer.SerializeToElement(await service.Messages(seller,id,older.GetProperty("messages")[0].GetProperty("MaTinNhan").GetInt32(),ct));
            Check(first.GetProperty("messages").GetArrayLength()==5 && !first.GetProperty("hasMore").GetBoolean(),"oldest page exhausted");
            await Denied(async () => { await service.MarkRead(new RequestActor(3,"Buyer"),id,ct); },403,"other buyer cannot mark read");
            Check(await db.TinNhan.CountAsync() == 65,"rejected sends did not create rows");
            Console.WriteLine($"Chat SQL checks: {count} PASS (disposable localhost database)");
        }
        finally
        {
            // database is generated here, never supplied by input/config. Guard cleanup explicitly.
            if (!System.Text.RegularExpressions.Regex.IsMatch(database, "^StillGoodChatTest_[a-f0-9]{32}$")) throw new Exception("Unsafe test database name");
            await using var drop = new SqlCommand($"ALTER DATABASE [{database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{database}]",master);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
