using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace StillGood.Configuration;

public static class DotEnvConfiguration
{
    // Plain KEY=value, JSON double quotes or literal single quotes. No evaluation,
    // interpolation or inline-comment stripping: secret bytes must remain intact.
    public static IConfigurationBuilder AddLocalDotEnv(this IConfigurationBuilder builder, string path)
    {
        if (!File.Exists(path)) return builder;
        var values = new Dictionary<string, string?>();
        var number = 0;
        foreach (var raw in File.ReadLines(path))
        {
            number++;
            var line = raw.Trim();
            if (line.Length == 0 || line.StartsWith('#')) continue;
            if (line.StartsWith("export ")) line = line[7..].TrimStart();
            var separator = line.IndexOf('=');
            if (separator < 1) throw new FormatException($"Invalid .env entry at line {number}.");
            var key = line[..separator].Trim();
            if (key.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '_'))
                throw new FormatException($"Invalid .env key at line {number}.");
            var value = line[(separator + 1)..].Trim();
            if (value.StartsWith('"'))
            {
                try { value = JsonSerializer.Deserialize<string>(value) ?? ""; }
                catch (JsonException) { throw new FormatException($"Invalid .env quoted value at line {number}."); }
            }
            else if (value.StartsWith('\''))
            {
                if (value.Length < 2 || !value.EndsWith('\''))
                    throw new FormatException($"Invalid .env quoted value at line {number}.");
                value = value[1..^1];
            }
            values[key.Replace("__", ":")] = value;
        }
        return builder.AddInMemoryCollection(values);
    }
}
