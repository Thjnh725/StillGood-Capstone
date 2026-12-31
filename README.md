# StillGood · Near-expiry marketplace

StillGood is a graduation project for buying and selling products that are approaching their expiry dates. Sellers manage inventory by **batch**, so two batches of the same product can have different prices, remaining quantities and expiry dates.

**Stack**  C# · ASP.NET Core 8 · Entity Framework Core · SQL Server · React · TypeScript · SignalR

## How a batch moves through the marketplace

1. A seller enters the quantity, arrival date, expiry date and discount limits for a batch.
2. With automatic pricing enabled, the discount increases as the batch approaches expiry. For a product priced at 100,000 VND with a 10–50% discount range, the halfway price is 70,000 VND.
3. Sellers can pause sales for one batch while keeping the rest of the product available. The API checks ownership, stock and expiry before allowing sales to resume.
4. A background worker updates expiry levels. The sellability check also evaluates the current time, so an expired batch cannot be purchased between scans.

## Code tour

| Area | Implementation |
| --- | --- |
| Pricing and availability | [Batch pricing](backend/api-v2/Domain/Pricing/Pricing.cs) and [expiry thresholds](backend/api-v2/Domain/Pricing/ExpiryRules.cs) |
| Seller workflow | [React inventory panel](frontend/web/apps/seller/src/features/seller/seller-lots-panel.tsx) and [API validation](backend/api-v2/Services/Implementations/LotService.cs) |
| Expiry monitoring | [Background worker](backend/api-v2/Services/Notifications/InventoryExpiryWorker.cs) and [inventory service](backend/api-v2/Services/Implementations/InventoryService.cs) |
| Web apps | [Buyer](frontend/web), [seller](frontend/web/apps/seller) and [admin](frontend/web/apps/admin) |
| Other clients and services | [Buyer app](frontend/mobile), [seller app](frontend/mobile-seller), [shipping simulator](backend/shipping-simulator) and [assistant service](backend/ai-service) |

## Run the seller inventory tests

These checks cover batch filters, expiry boundaries, inventory totals, price changes and the seller interface. They run locally without SQL Server, payment accounts or cloud credentials. From the repository root, use Node.js 24 and npm.

```sh
cd frontend/web
npm ci --ignore-scripts
node --experimental-strip-types --test tests/ui-backport-lots.test.mjs tests/seller-lots-ui.test.mjs tests/seller-lots-unified.test.mjs
```

## Build and configure locally

Build the API from the repository root with a .NET SDK that supports .NET 8.

```sh
dotnet build backend/api-v2/StillGood.Api.V2.csproj
```

To run the application, use a local development database and your own settings.

1. Create an empty SQL Server database, for example `StillGoodLocal`. Start with the [empty schema](backend/database/DATABASE_SCHEMA_V2_EMPTY_DB.sql). Review the [versioned migrations](backend/database/migrations) for the features you need. The directory also contains rollback scripts.
2. In `backend/api-v2`, copy `appsettings.example.json` to `appsettings.Development.json` and `.env.example` to `.env`. Uncomment and set `ConnectionStrings__DefaultConnection` and `JwtOptions__SecretKey` locally. Use a unique random signing key of at least 32 bytes. Set `Uploads__PublicBaseUrl` to `http://localhost:5099` for local development.
3. From the repository root, run `dotnet run --project backend/api-v2` in Development. The local API uses port 5099.
4. In `frontend/web`, copy `.env.example` to `.env` and run `npm run dev` after installing dependencies. The seller and admin apps have their own package files and dev commands in `apps/seller` and `apps/admin`.
5. Payments, cloud storage and the assistant require their own configuration. Cloud resource names in this edition are placeholders.

## About this edition

This public snapshot includes the application source, tests and database structure. It excludes private project records, uploaded media, database contents, deployment settings and repository history. The separate Flutter prototype lives in [StillGood](https://github.com/Thjnh725/StillGood).

The original project history also records UI contributions to the buyer checkout, reviews and complaints screens.
