namespace StillGood.Api.V2.Domain;

// When a store is warned or temporarily locked for complaints. Counts are of distinct accepted complaints inside the
// window; the window restarts when a lock begins, so the same complaints never lock a store twice.
public static class ViolationRules
{
    public const int DefaultWarningCount = 3;
    public const int DefaultLockCount = 6;
    public const int DefaultLockDays = 7;
    public const int DefaultWindowDays = 30;

    public enum Action { None, Warn, Lock }

    public static byte ProposedLevel(int count, int warnAt, int lockAt, byte currentLevel, bool active)
    {
        // Retired restriction level has the same effective behavior as a warning.
        if (currentLevel == 2) currentLevel = 1;
        return !active || currentLevel >= 4 ? currentLevel : Decide(count, warnAt, lockAt, currentLevel) switch
        {
            Action.Lock => (byte)Math.Max(3, (int)currentLevel),
            Action.Warn => (byte)Math.Max(1, (int)currentLevel),
            _ => currentLevel,
        };
    }

    public static Action Decide(int distinctComplaints, int warnAt, int lockAt, int currentLevel) =>
        distinctComplaints >= lockAt ? Action.Lock
        : distinctComplaints >= warnAt && currentLevel < 1 ? Action.Warn
        : Action.None;

    // Counting starts at the later of the window start and the moment the last lock began.
    public static DateTime CountFrom(DateTime now, int windowDays, DateTime? lockedAt)
    {
        var windowStart = now.AddDays(-windowDays);
        return lockedAt is { } at && at > windowStart ? at : windowStart;
    }
}
