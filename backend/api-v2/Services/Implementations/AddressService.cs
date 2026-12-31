using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class AddressService(V2DbContext db) : IAddressService
{

    public async Task<object> Get(RequestActor actor, CancellationToken ct) => await db.DiaChiNguoiMua.Where(x => x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE").AsNoTracking().ToListAsync(ct);

    public Task<DiaChiNguoiMua> Create(RequestActor actor, AddressRequest r, CancellationToken ct) => Save(actor, null, r, ct);

    public Task<DiaChiNguoiMua> Update(RequestActor actor, int id, AddressRequest r, CancellationToken ct) => Save(actor, id, r, ct);

    private async Task<DiaChiNguoiMua> Save(RequestActor actor, int? id, AddressRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var address = id.HasValue ? await db.DiaChiNguoiMua.SingleOrDefaultAsync(x => x.MaDiaChi == id && x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE", ct) ?? throw new ApiException(404, "Address not found.") : new DiaChiNguoiMua { MaNguoiMua = actor.Id, TrangThai = "ACTIVE" };
        if (r.MacDinh)
        {
            await db.DiaChiNguoiMua.Where(x => x.MaNguoiMua == actor.Id && x.MacDinh).ExecuteUpdateAsync(s => s.SetProperty(x => x.MacDinh, false), ct);
        }
        address.DiaChi = r.DiaChi;
        address.TenNguoiNhan = r.TenNguoiNhan;
        address.SDT = r.SDT;
        address.MacDinh = r.MacDinh;
        address.KinhDo = r.KinhDo;
        address.ViDo = r.ViDo;
        address.UpdatedAt = DateTime.UtcNow;
        if (!id.HasValue)
            db.DiaChiNguoiMua.Add(address);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return address;
    }


    public async Task<bool> Delete(RequestActor actor, int id, CancellationToken ct)
    {
        var count = await db.DiaChiNguoiMua.Where(x => x.MaDiaChi == id && x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE").ExecuteUpdateAsync(s => s.SetProperty(x => x.TrangThai, "DELETED").SetProperty(x => x.MacDinh, false), ct);
        if (count == 0)
            return false;
        return true;
    }


}

