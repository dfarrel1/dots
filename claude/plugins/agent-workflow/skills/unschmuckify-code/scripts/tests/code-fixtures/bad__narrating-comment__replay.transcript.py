import socket

from scapy.all import rdpcap


def replay(pcap_file, addr):
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    # Read packets from file
    packets = rdpcap(str(pcap_file))
    # Loop through packets and send to socket
    for packet in packets:
        sock.sendto(bytes(packet), addr)
