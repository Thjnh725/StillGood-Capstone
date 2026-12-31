using System.Collections.Concurrent;
namespace StillGood.Api.V2.Security;

public sealed class TokenRevocations
{
    private readonly ConcurrentDictionary<string, DateTime> entries = new();
    public void Revoke(string id, DateTime until)
    {
        foreach (var entry in entries.Where(x => x.Value <= DateTime.UtcNow))
            entries.TryRemove(entry.Key, out _);
        entries[id] = until;
    }
    public bool Contains(string? id) => id != null && entries.TryGetValue(id, out var expiry) && expiry > DateTime.UtcNow;
}

