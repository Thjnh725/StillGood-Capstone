using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Extensions;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddMarketplaceServices(this IServiceCollection services)
    {
        services.AddSingleton<StillGood.Api.V2.Integrations.PayOS.PayosSettings>();
        services.AddHttpClient<StillGood.Api.V2.Integrations.PayOS.IPayosGateway, StillGood.Api.V2.Integrations.PayOS.PayosGateway>(client => client.Timeout = TimeSpan.FromSeconds(20));
        services.AddScoped<IPayosPaymentService, PayosPaymentService>();
        services.AddScoped<IAccountService, AccountService>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IPasswordResetService, PasswordResetService>();
        services.AddScoped<IProfileService, ProfileService>();
        services.AddScoped<IOwnershipService, OwnershipService>();
        services.AddScoped<IProductService, ProductService>();
        services.AddScoped<ILotService, LotService>();
        services.AddScoped<IAvailabilityService, AvailabilityService>();
        services.AddScoped<ICartService, CartService>();
        services.AddScoped<IOrderService, OrderService>();
        services.AddScoped<IPickupSlotService, PickupSlotService>();
        services.AddScoped<IAddressService, AddressService>();
        services.AddScoped<ICategoryService, CategoryService>();
        services.AddScoped<IStoreService, StoreService>();
        services.AddScoped<IDashboardAnalyticsService, DashboardAnalyticsService>();
        services.AddScoped<IApprovalService, ApprovalService>();
        services.AddScoped<IReviewService, ReviewService>();
        services.AddScoped<IComplaintService, ComplaintService>();
        services.AddScoped<IInventoryService, InventoryService>();
        services.AddScoped<IRefundService, RefundService>();
        services.AddSingleton<IBankInfoProtector, BankInfoProtector>();
        services.AddScoped<IBankInfoService, BankInfoService>();
        services.AddScoped<ISettlementService, SettlementService>();
        services.AddScoped<IPlatformLedgerService, PlatformLedgerService>();
        services.AddScoped<IWalletService, WalletService>();
        services.AddScoped<IBuyerWalletService, BuyerWalletService>();
        services.AddScoped<IViolationService, ViolationService>();
        services.AddScoped<IVoucherService, VoucherService>();
        services.AddScoped<IShippingService, ShippingService>();
        services.AddScoped<IShippingWorkflowService, ShippingWorkflowService>();
        services.AddScoped<IShipperPortalService, ShipperPortalService>();
        services.AddScoped<CarrierRequestVerifier>();
        services.AddScoped<IDeliveryProofService, DeliveryProofService>();
        services.AddScoped<IPaymentService, PaymentService>();
        services.AddScoped<IChatService, ChatService>();
        services.AddScoped<INotificationService, NotificationService>();
        services.AddSingleton<NotificationQueue>();
        services.AddHostedService<NotificationWorker>();
        services.AddSingleton<IPushSender, NoOpPushSender>();
        services.AddSingleton<TokenRevocations>();
        services.AddScoped<IMoMoPaymentService, MoMoPaymentService>();
        services.AddHttpClient<IMomoGatewayClient, MomoGatewayClient>(client => client.Timeout = TimeSpan.FromSeconds(40));
        services.AddHttpClient<IShippingCarrierClient, ShippingCarrierClient>(client => client.Timeout = TimeSpan.FromSeconds(15));
        return services;
    }

    public static IServiceCollection AddMarketplaceWorkers(this IServiceCollection services)
    {
        services.AddHostedService<ShippingOutboxWorker>();
        services.AddHostedService<MomoPaymentRecoveryWorker>();
        services.AddHostedService<PickupReminderWorker>();
        services.AddHostedService<WalletReleaseWorker>();
        services.AddHostedService<ComplaintDeadlineWorker>();
        services.AddHostedService<StoreAutoUnlockWorker>();
        services.AddHostedService<ExpiredReservationWorker>();
        services.AddHostedService<InventoryExpiryWorker>();
        return services;
    }
}
