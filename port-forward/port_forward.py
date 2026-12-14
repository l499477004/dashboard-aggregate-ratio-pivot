#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
port_forward.py —— 本机端口转发到远端主机（默认同端口）

每个被指定的端口，会在本机监听，收到的连接转发到 <target>:<同端口>。

用法示例：
    python port_forward.py 8080 8081 9000
    python port_forward.py 8080-8090
    python port_forward.py --target 192.168.1.222 5173 3000
    python port_forward.py --file ports.txt
    python port_forward.py --map 8080=80 --map 9000=9001
    python port_forward.py --check 8080 8081

参数：
    --target    远端主机，默认 192.168.1.222
    --listen    本机监听地址，默认 0.0.0.0（局域网其他机器也能连）
                想只允许本机访问就写 --listen 127.0.0.1
    --map       自定义映射 LOCAL=REMOTE，可重复，优先级高于同端口
    --file      从文本文件读端口列表（每行一个端口或区间，# 为注释）
    --check     只探测目标端口连通性，不启动转发
"""

import argparse
import os
import select
import socket
import sys
import threading
import time

DEFAULT_TARGET = "192.168.1.222"
BUF = 65536

try:  # Windows 控制台中文不乱码
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

_print_lock = threading.Lock()


def log(msg: str) -> None:
    with _print_lock:
        print(time.strftime("[%H:%M:%S] ") + msg, flush=True)


# ---------------------------------------------------------------- 参数解析

def parse_port(token: str) -> list:
    """支持 '8080' 与 '8080-8090' 两种写法。"""
    token = token.strip()
    if not token:
        return []
    if "-" in token:
        a, b = token.split("-", 1)
        a, b = int(a), int(b)
        if a > b:
            a, b = b, a
        return list(range(a, b + 1))
    return [int(token)]


def parse_port_file(path: str) -> list:
    ports = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.split("#", 1)[0].strip()
            if line:
                ports.extend(parse_port(line))
    return ports


def parse_map(pairs) -> dict:
    mapping = {}
    for item in pairs or []:
        if "=" not in item:
            raise SystemExit(f"--map 格式错误：{item!r}，应为 LOCAL=REMOTE")
        a, b = item.split("=", 1)
        mapping[int(a)] = int(b)
    return mapping


# ---------------------------------------------------------------- 转发核心

def _set_keepalive(sock: socket.socket) -> None:
    try:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    except OSError:
        pass


def _relay(client: socket.socket, remote: socket.socket, tag: int) -> None:
    """双向中继，支持半关闭（一边发完 FIN 后另一边仍可回数据）。"""
    peers = [client, remote]
    try:
        while peers:
            try:
                readable, _, errored = select.select(peers, [], peers)
            except (OSError, ValueError):
                return
            if errored:
                return
            for sock in readable:
                other = remote if sock is client else client
                try:
                    data = sock.recv(BUF)
                except OSError:
                    return
                if data:
                    try:
                        other.sendall(data)
                    except OSError:
                        return
                else:
                    # 这一侧读完了，把 FIN 传给对端，继续等对端数据
                    try:
                        other.shutdown(socket.SHUT_WR)
                    except OSError:
                        pass
                    if sock in peers:
                        peers.remove(sock)
    finally:
        for sock in (client, remote):
            try:
                sock.close()
            except OSError:
                pass


def _handle(client: socket.socket, addr, local_port: int, remote_host: str, remote_port: int) -> None:
    _set_keepalive(client)
    try:
        remote = socket.create_connection((remote_host, remote_port), timeout=10)
    except OSError as exc:
        log(f"[x] {local_port}: 连不上 {remote_host}:{remote_port} -> {exc}")
        try:
            client.close()
        except OSError:
            pass
        return

    remote.settimeout(None)
    _set_keepalive(remote)
    log(f"[>] {local_port}: {addr[0]}:{addr[1]} 接入")
    started = time.time()
    try:
        _relay(client, remote, local_port)
    finally:
        log(f"[<] {local_port}: {addr[0]}:{addr[1]} 断开，持续 {time.time() - started:.1f}s")


def _accept_loop(ls: socket.socket, local_port: int, remote_host: str, remote_port: int) -> None:
    while True:
        try:
            client, addr = ls.accept()
        except OSError:
            return
        threading.Thread(
            target=_handle,
            args=(client, addr, local_port, remote_host, remote_port),
            daemon=True,
        ).start()


def start_listener(listen_host: str, local_port: int, remote_host: str, remote_port: int) -> bool:
    ls = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        ls.bind((listen_host, local_port))
        ls.listen(128)
    except OSError as exc:
        log(f"[!] 端口 {local_port} 监听失败（可能被占用）：{exc}")
        try:
            ls.close()
        except OSError:
            pass
        return False

    log(f"[+] 监听 {listen_host}:{local_port}  ->  {remote_host}:{remote_port}")
    threading.Thread(
        target=_accept_loop,
        args=(ls, local_port, remote_host, remote_port),
        daemon=True,
    ).start()
    return True


# ---------------------------------------------------------------- 连通性探测

def check_ports(remote_host: str, ports: list, mapping: dict, timeout: float = 2.0) -> None:
    ok = 0
    for port in ports:
        rp = mapping.get(port, port)
        try:
            with socket.create_connection((remote_host, rp), timeout=timeout):
                log(f"[✓] {remote_host}:{rp} 可连通")
                ok += 1
        except OSError as exc:
            log(f"[×] {remote_host}:{rp} 不可达 -> {exc}")
    log(f"探测完成：{ok}/{len(ports)} 个端口可连通")


# ---------------------------------------------------------------- 入口

def main() -> int:
    ap = argparse.ArgumentParser(
        description="本机端口转发到远端主机（默认同端口）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="示例：python port_forward.py 8080 8081 9000\n"
               "      python port_forward.py 8080-8090\n"
               "      python port_forward.py --map 8080=80",
    )
    ap.add_argument("ports", nargs="*", help="要转发的端口，支持 8080 或 8080-8090")
    ap.add_argument("--target", default=DEFAULT_TARGET, help=f"远端主机（默认 {DEFAULT_TARGET}）")
    ap.add_argument("--listen", default="0.0.0.0", help="本机监听地址（默认 0.0.0.0）")
    ap.add_argument("--map", action="append", metavar="LOCAL=REMOTE", help="自定义端口映射，可重复")
    ap.add_argument("--file", help="从文件读取端口列表")
    ap.add_argument("--check", action="store_true", help="只探测目标端口连通性")
    args = ap.parse_args()

    mapping = parse_map(args.map)

    ports = []
    for token in args.ports:
        ports.extend(parse_port(token))
    if args.file:
        if not os.path.exists(args.file):
            raise SystemExit(f"端口文件不存在：{args.file}")
        ports.extend(parse_port_file(args.file))
    ports.extend(mapping.keys())

    # 去重保序
    seen = set()
    ports = [p for p in ports if not (p in seen or seen.add(p))]

    if not ports:
        ap.print_help()
        print("\n至少指定一个端口，例如：python port_forward.py 8080 8081")
        return 2

    if args.check:
        check_ports(args.target, ports, mapping)
        return 0

    log(f"目标主机：{args.target}   共 {len(ports)} 个端口")
    started = 0
    for port in ports:
        if start_listener(args.listen, port, args.target, mapping.get(port, port)):
            started += 1

    if started == 0:
        log("没有任何端口启动成功，退出")
        return 1

    log(f"就绪，{started}/{len(ports)} 个端口在转发。Ctrl+C 退出。")
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        log("收到退出信号，已停止。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
