using Microsoft.Data.SqlClient;

internal static class LocalBackupRestoreTests
{
    public static async Task Run(SqlConnection master, string database)
    {
        if (master.DataSource != "localhost" || !database.StartsWith("StillGood_ExpiryTest_", StringComparison.Ordinal)
            || !Guid.TryParseExact(database["StillGood_ExpiryTest_".Length..], "N", out _))
            throw new InvalidOperationException("Backup test requires its own disposable localhost database.");
        var restored = database + "_Restore";
        var backup = Path.GetFullPath(Path.Combine("..", "_tmp", database + ".bak"));
        Directory.CreateDirectory(Path.GetDirectoryName(backup)!);
        var files = new List<(string Logical, string Physical, string Type)>();
        await using (var reader = await new SqlCommand($"SELECT name,physical_name,type_desc FROM [{database}].sys.database_files", master).ExecuteReaderAsync())
            while (await reader.ReadAsync()) files.Add((reader.GetString(0), reader.GetString(1), reader.GetString(2)));
        static string Literal(string value) => "N'" + value.Replace("'", "''") + "'";
        try
        {
            var command = new SqlCommand($"BACKUP DATABASE [{database}] TO DISK={Literal(backup)} WITH COPY_ONLY, CHECKSUM", master) { CommandTimeout = 120 };
            await command.ExecuteNonQueryAsync();
            await new SqlCommand($"RESTORE VERIFYONLY FROM DISK={Literal(backup)} WITH CHECKSUM", master) { CommandTimeout = 120 }.ExecuteNonQueryAsync();
            var moves = files.Select((file, i) => "MOVE " + Literal(file.Logical) + " TO " +
                Literal(Path.Combine(Path.GetDirectoryName(file.Physical)!, restored + "_" + i + (file.Type == "LOG" ? ".ldf" : ".mdf"))));
            await new SqlCommand($"RESTORE DATABASE [{restored}] FROM DISK={Literal(backup)} WITH " + string.Join(",", moves), master)
                { CommandTimeout = 120 }.ExecuteNonQueryAsync();
            foreach (var table in new[] { "LoSanPham", "ThongBao", "CanhBaoHanSuDung", "ChiTietDonHang" })
            {
                var delta = (int)(await new SqlCommand($"SELECT (SELECT COUNT(*) FROM [{database}].dbo.{table}) - " +
                    $"(SELECT COUNT(*) FROM [{restored}].dbo.{table})", master).ExecuteScalarAsync())!;
                if (delta != 0) throw new Exception("Restored row count mismatch: " + table);
                Console.WriteLine("PASS local backup/restore row count " + table);
            }
            foreach (var (table, columns) in new[] {
                ("LoSanPham", "MaLo,MucDoCanHan,TrangThai,SoLuongTon,SoLuongDaGiu,HanSuDung"),
                ("ChiTietDonHang", "MaChiTietDonHang,MaDonHang,MaLo,SoLuong,MucDoCanHanLucBan,HanSuDungLucBan,ThoiDiemBan") })
            {
                var difference = (int)(await new SqlCommand($"SELECT COUNT(*) FROM (SELECT {columns} FROM [{database}].dbo.{table} " +
                    $"EXCEPT SELECT {columns} FROM [{restored}].dbo.{table}) AS differences", master).ExecuteScalarAsync())!;
                if (difference != 0) throw new Exception("Restored values mismatch: " + table);
                Console.WriteLine("PASS local backup/restore preserves stock and sale snapshot values " + table);
            }
            Console.WriteLine("PASS local backup checksum verified and restored into separate database");
        }
        finally
        {
            await new SqlCommand($"IF DB_ID('{restored}') IS NOT NULL BEGIN ALTER DATABASE [{restored}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{restored}]; END", master).ExecuteNonQueryAsync();
            if (File.Exists(backup)) File.Delete(backup);
        }
    }
}
