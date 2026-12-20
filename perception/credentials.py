"""Store camera passwords in the current Windows user's credential vault."""

import logging
import sys

if sys.platform == "win32":
    from win32ctypes.pywin32 import pywintypes, win32cred


def target(host):
    return f"MagicDuel/PineaCam/root@{host}"


def password_for(host):
    if sys.platform != "win32":
        return None
    try:
        entry = win32cred.CredRead(target(host), win32cred.CRED_TYPE_GENERIC)
    except pywintypes.error:
        return None
    return entry["CredentialBlob"].decode("utf-16-le")


def remember(host, password):
    if sys.platform == "win32" and password and password_for(host) != password:
        try:
            win32cred.CredWrite(
                {
                    "Type": win32cred.CRED_TYPE_GENERIC,
                    "TargetName": target(host),
                    "UserName": "root",
                    "CredentialBlob": password,
                    "Persist": win32cred.CRED_PERSIST_LOCAL_MACHINE,
                }
            )
        except pywintypes.error:
            logging.warning("Windows 凭据保存失败，本次连接继续使用")
