using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Common;

public sealed record StatusRequest([Required, MaxLength(30)] string TrangThai, [MaxLength(500)] string? LyDo = null);

