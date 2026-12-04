# Extra check: every installer script must parse as Windows PowerShell 5.1 syntax (and 7.x).
@{
    IncludeRules = @('PSUseCompatibleSyntax')
    Rules        = @{
        PSUseCompatibleSyntax = @{
            Enable         = $true
            TargetVersions = @('5.1', '7.0')
        }
    }
}
