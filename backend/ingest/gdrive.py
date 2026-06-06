"""
Google Drive & Sheets helpers.
Uses a Service Account for authentication — no OAuth browser flow needed.
"""

import io
from pathlib import Path
import pandas as pd
from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload


SCOPES = [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/spreadsheets.readonly",
]


def _get_credentials(service_account_key_path: str):
    return service_account.Credentials.from_service_account_file(
        service_account_key_path,
        scopes=SCOPES,
    )


def load_sheet_as_dataframe(service_account_key_path: str, sheet_id: str) -> pd.DataFrame:
    """
    Load the first sheet of a Google Spreadsheet as a DataFrame.
    The service account must have at least Viewer access to the sheet.
    """
    creds = _get_credentials(service_account_key_path)
    service = build("sheets", "v4", credentials=creds)

    result = service.spreadsheets().values().get(
        spreadsheetId=sheet_id,
        range="A1:ZZ",  # grab everything
    ).execute()

    values = result.get("values", [])
    if not values:
        return pd.DataFrame()

    headers = values[0]
    rows = values[1:]

    # Pad short rows
    padded = [row + [""] * (len(headers) - len(row)) for row in rows]
    return pd.DataFrame(padded, columns=headers)


def download_cv_from_drive(service_account_key_path: str, file_id: str, dest_path: str):
    """
    Download a file from Google Drive by file ID.
    Destination directory must exist.
    """
    creds = _get_credentials(service_account_key_path)
    service = build("drive", "v3", credentials=creds)

    Path(dest_path).parent.mkdir(parents=True, exist_ok=True)

    request = service.files().get_media(fileId=file_id)
    fh = io.FileIO(dest_path, "wb")
    downloader = MediaIoBaseDownload(fh, request)

    done = False
    while not done:
        status, done = downloader.next_chunk()

    fh.close()


def list_drive_folder_files(service_account_key_path: str, folder_id: str) -> list[dict]:
    """
    List all files in a Drive folder.
    Returns list of {id, name, mimeType, webViewLink}.
    """
    creds = _get_credentials(service_account_key_path)
    service = build("drive", "v3", credentials=creds)

    results = []
    page_token = None

    while True:
        response = service.files().list(
            q=f"'{folder_id}' in parents and trashed=false",
            fields="nextPageToken, files(id, name, mimeType, webViewLink)",
            pageToken=page_token,
        ).execute()

        results.extend(response.get("files", []))
        page_token = response.get("nextPageToken")
        if not page_token:
            break

    return results
