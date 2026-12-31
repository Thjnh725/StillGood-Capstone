using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

public abstract class ApiControllerBase : ControllerBase
{
    protected RequestActor Actor => CurrentUser.From(User);
}

