using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/complaints")]
public sealed class ComplaintsController(IComplaintService service, IBankInfoService bank) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get(CancellationToken ct) => await service.Get(Actor, ct);

    [HttpGet("{id:int}")]
    public async Task<object> Get(int id, CancellationToken ct) => await service.Get(Actor, id, ct);

    [HttpPost, Authorize(Roles = "Buyer")]
    public async Task<KhieuNai> Create(ComplaintRequest r, CancellationToken ct) => await service.Create(Actor, r, ct);

    [HttpPatch("{id:int}/status"), Authorize(Roles = "Staff,Admin")]
    public async Task<IActionResult> Status(int id, ComplaintStatusRequest r, CancellationToken ct)
    {
        await service.Status(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/evidence"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> Evidence(int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        await service.Evidence(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/seller-response"), Authorize(Roles = "Seller")]
    public async Task<IActionResult> SellerResponse(int id, ComplaintSellerResponseRequest r, CancellationToken ct)
    {
        await service.SellerResponse(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/seller-accept"), Authorize(Roles = "Seller")]
    public async Task<IActionResult> SellerAcceptResult(int id, CancellationToken ct)
    {
        await service.SellerAcceptResult(Actor, id, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/appeal"), Authorize(Roles = "Seller")]
    public async Task<IActionResult> Appeal(int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        await service.Appeal(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement"), Authorize(Roles = "Staff,Admin,Seller")]
    public async Task<IActionResult> Replacement(int id, ComplaintReplacementRequest r, CancellationToken ct)
    {
        await service.Replacement(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement/not-received"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> ReplacementNotReceived(int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        await service.ReplacementNotReceived(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement/verify"), Authorize(Roles = "Staff,Admin")]
    public async Task<IActionResult> VerifyReplacement(int id, ComplaintReplacementVerifyRequest r, CancellationToken ct)
    {
        await service.VerifyReplacement(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement/unavailable"), Authorize(Roles = "Seller")]
    public async Task<IActionResult> ReplacementUnavailable(int id, ComplaintReplacementUnavailableRequest r, CancellationToken ct)
    {
        await service.ReplacementUnavailable(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement/accept-refund"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> ReplacementToRefund(int id, CancellationToken ct)
    {
        await service.ReplacementToRefund(Actor, id, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement/decline-refund"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> ReplacementUnavailableDispute(int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        await service.ReplacementUnavailableDispute(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/returned-goods"), Authorize(Roles = "Seller,Staff,Admin")]
    public async Task<IActionResult> InspectReturnedGoods(int id, ComplaintReturnedGoodsRequest r, CancellationToken ct)
    {
        await service.InspectReturnedGoods(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/withdraw"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> Withdraw(int id, ComplaintWithdrawRequest r, CancellationToken ct)
    {
        await service.Withdraw(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPut("{id:int}/bank-info"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> SaveBankInfo(int id, BankInfoRequest r, CancellationToken ct)
    {
        await bank.Save(Actor, id, r, ct);
        return NoContent();
    }

    [HttpGet("{id:int}/bank-info"), Authorize(Roles = "Buyer")]
    public async Task<object> BankInfo(int id, CancellationToken ct) => await bank.Masked(Actor, id, ct);

    [HttpPost("{id:int}/review-request"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> RequestReview(int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        await service.RequestReview(Actor, id, r, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/replacement/confirm"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> ConfirmReplacement(int id, CancellationToken ct)
    {
        await service.ConfirmReplacement(Actor, id, ct);
        return NoContent();
    }

}

