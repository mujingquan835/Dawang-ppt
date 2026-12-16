"""Render a trusted Dawang PPTX copy in PowerPoint's own temporary directory."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

EXPORT = '''
on run argv
    set sourceFile to POSIX file (item 1 of argv)
    set pdfPath to (POSIX file (item 2 of argv)) as text
    set docName to item 3 of argv
    tell application "Microsoft PowerPoint"
        with timeout of 90 seconds
            if exists presentation docName then error "Already open"
            open sourceFile
            set pres to presentation docName
            try
                set n to count slides of pres
                save pres in pdfPath as save as PDF
                delay 1
            on error msg number errNum
                close pres saving no
                error msg number errNum
            end try
            close pres saving no
            return n
        end timeout
    end tell
end run
'''


def render(source, target):
    if source.suffix.lower() != '.pptx' or target.suffix.lower() != '.pdf':
        raise ValueError('Expected input.pptx and output.pdf')
    if target.exists():
        raise FileExistsError(target)
    root = Path.home() / 'Library/Containers/com.microsoft.Powerpoint/Data/tmp'
    if not root.is_dir():
        raise RuntimeError('PowerPoint temporary folder unavailable')
    with tempfile.TemporaryDirectory(prefix='Dawang-', dir=root) as folder:
        work = Path(folder)
        slide = work / (work.name + '.pptx')
        pdf = work / 'preview.pdf'
        shutil.copyfile(source, slide)
        result = subprocess.run(['osascript', '-', str(slide), str(pdf), slide.name],
                                input=EXPORT, text=True, capture_output=True)
        if result.returncode:
            raise RuntimeError(result.stderr)
        with pdf.open('rb') as src:
            if src.read(5) != b'%PDF-':
                raise ValueError('PowerPoint did not produce a PDF')
            src.seek(0)
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as dest:
                shutil.copyfileobj(src, dest)
        print(source.name, result.stdout.strip(), target)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pptx', type=Path)
    parser.add_argument('pdf', type=Path)
    args = parser.parse_args()
    render(args.pptx, args.pdf)
