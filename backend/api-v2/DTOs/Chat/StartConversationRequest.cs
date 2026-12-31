using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Chat;

public sealed record StartConversationRequest([Range(1, int.MaxValue)] int MaCuaHang);
