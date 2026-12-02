# PSScriptAnalyzer settings for install.ps1.
# Write-Host is intentional: the installer is run interactively (irm | iex) and prints
# coloured progress for a person; it returns no pipeline output.
@{
    Severity     = @('Error', 'Warning', 'Information')
    ExcludeRules = @('PSAvoidUsingWriteHost')
}
