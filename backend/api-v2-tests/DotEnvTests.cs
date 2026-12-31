using Microsoft.Extensions.Configuration;
using StillGood.Configuration;

internal static class DotEnvTests
{
    public static void Run()
    {
        var path = Path.GetTempFileName();
        var checks = 0;
        void Check(bool ok) { if (!ok) throw new Exception("Dotenv assertion failed"); checks++; }
        try
        {
            File.WriteAllText(path, "# comment\nConnectionStrings__DefaultConnection=server=test;password=a=b#c\nexport Sample__Secret=\"  literal $#value=  \"\nSample__Single='  single #=  '\nSample__Empty=\nSample__Escape=\"a\\\\b\"\n");
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Sample:Secret"] = "old" }).AddLocalDotEnv(path).Build();
            Check(config["ConnectionStrings:DefaultConnection"] == "server=test;password=a=b#c");
            Check(config["Sample:Secret"] == "  literal $#value=  ");
            Check(config["Sample:Single"] == "  single #=  ");
            Check(config["Sample:Empty"] == "");
            Check(config["Sample:Escape"] == "a\\b");
            Check(new ConfigurationBuilder().AddLocalDotEnv(path).AddInMemoryCollection(new Dictionary<string, string?> { ["Sample:Secret"] = "hosting" }).Build()["Sample:Secret"] == "hosting");
            Check(new ConfigurationBuilder().AddLocalDotEnv(path + ".missing").Build()["missing"] == null);
            foreach (var invalid in new[] { "NO_SEPARATOR", "bad-key=hidden", "SECRET=\"hidden", "SECRET='hidden" })
            {
                File.WriteAllText(path, invalid);
                try { new ConfigurationBuilder().AddLocalDotEnv(path); throw new Exception("Invalid dotenv accepted"); }
                catch (FormatException ex) { Check(!ex.Message.Contains("hidden")); }
            }
            Console.WriteLine($"Dotenv checks: {checks} PASS");
        }
        finally { File.Delete(path); }
    }
}
