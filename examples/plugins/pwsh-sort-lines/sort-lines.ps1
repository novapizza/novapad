#Requires -Version 7.0
# Sorts the lines of the text on stdin and writes them to stdout.
# Contract with index.js: plain UTF-8 text in on stdin, plain UTF-8 text out on stdout,
# anything on stderr (or a non-zero exit code) is reported to the user as an error.

$ErrorActionPreference = 'Stop'

# A console started by a GUI app uses the system code page, not UTF-8. Force UTF-8 both ways
# (no BOM) so non-ASCII text survives the round trip.
$utf8 = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8

$text = [Console]::In.ReadToEnd()

# Keep the selection's own line ending and its trailing newline, if it had one.
$eol = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
$hasTrailingEol = $text.EndsWith($eol)
if ($hasTrailingEol) { $text = $text.Substring(0, $text.Length - $eol.Length) }

$sorted = $text -split [regex]::Escape($eol) | Sort-Object
$result = $sorted -join $eol
if ($hasTrailingEol) { $result += $eol }

# Write, not Write-Output: Write-Output would append a newline of its own.
[Console]::Out.Write($result)
