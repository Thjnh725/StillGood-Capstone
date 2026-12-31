namespace StillGood.Shipping.Api.Services;

public sealed class CarrierCredential
{
    public string Code { get; set; } = "";
    public string Secret { get; set; } = "";
}

public sealed class SimulatorOptions
{
    // MANUAL: the simulator never changes anything; people use the shipper portal.
    // AUTO: it plays the shipper, step by step, through the marketplace's own workflow API.
    public string Mode { get; set; } = "MANUAL";
    public string ApiBaseUrl { get; set; } = "http://localhost:5099";
    public int StepDelaySeconds { get; set; } = 3;
    public double FailureRate { get; set; }
    public List<CarrierCredential> Carriers { get; set; } = [];
    public bool IsAuto => string.Equals(Mode, "AUTO", StringComparison.OrdinalIgnoreCase);
}
