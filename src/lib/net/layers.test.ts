import { describe, expect, it } from 'vitest';
import { layersFor, packetAt, rowOf } from './layers';

const names = (model: 'osi' | 'tcpip', key: 'label' | 'devices') =>
  layersFor({ model }).flatMap((layer) => (key === 'label' ? [layer.label] : layer.devices.map((device) => device.name)));

describe('layersFor', () => {
  it('lists the seven OSI layers with application on top', () => {
    expect(names('osi', 'label')).toEqual(['Application', 'Presentation', 'Session', 'Transport', 'Network', 'Data link', 'Physical']);
  });

  it('lists the four TCP/IP layers, and every OSI layer sits in exactly one of them', () => {
    const layers = layersFor({ model: 'tcpip' });
    expect(layers.map((layer) => layer.label)).toEqual(['Application', 'Transport', 'Internet', 'Link']);
    expect(layers.flatMap((layer) => layer.numbers).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('puts the devices from the brief at the layers they work at', () => {
    const at = (number: number) => layersFor({ model: 'osi' }).find((layer) => layer.numbers[0] === number)?.devices.map((device) => device.name);
    expect(at(2)).toContain('Switch');
    expect(at(3)).toContain('Router');
    expect(at(4)).toContain('Layer 4 load balancer');
    expect(at(7)).toContain('Layer 7 load balancer');
    expect(at(7)).toContain('WAF');
    expect(names('osi', 'devices')).toEqual(expect.arrayContaining(['Stateful firewall', 'Packet-filter firewall']));
  });

  it('gathers the devices of every OSI layer a TCP/IP layer covers, with no repeats', () => {
    const [application, , , link] = layersFor({ model: 'tcpip' });
    expect(application.devices.map((device) => device.name)).toEqual(
      expect.arrayContaining(['Layer 7 load balancer', 'WAF', 'TLS-terminating proxy']),
    );
    expect(link.devices.map((device) => device.name)).toEqual(expect.arrayContaining(['Switch', 'Cable']));
    const transportAndInternet = ['Transport', 'Internet'].flatMap((label) => layersFor({ model: 'tcpip' }).find((layer) => layer.label === label)?.devices ?? []);
    expect(transportAndInternet.filter((device) => device.name === 'NAT gateway')).toHaveLength(2);
  });

  it('says what each layer addresses by', () => {
    const addressedBy = (number: number) => layersFor({ model: 'osi' }).find((layer) => layer.numbers[0] === number)?.addressedBy;
    expect(addressedBy(2)).toContain('MAC');
    expect(addressedBy(3)).toContain('IP address');
    expect(addressedBy(4)).toContain('port');
    expect(addressedBy(7)).toContain('URL');
  });
});

describe('rowOf', () => {
  it('finds the TCP/IP row that holds an OSI layer', () => {
    const layers = layersFor({ model: 'tcpip' });
    expect(rowOf({ layers, number: 6 }).label).toBe('Application');
    expect(rowOf({ layers, number: 1 }).label).toBe('Link');
  });
});

describe('packetAt', () => {
  const osi = layersFor({ model: 'osi' });

  it('wraps the data in one more header at each step down', () => {
    expect(packetAt({ layers: osi, number: 7 }).map((part) => part.name)).toEqual(['HTTP message']);
    expect(packetAt({ layers: osi, number: 4 }).map((part) => part.name)).toEqual(['TCP header', 'TLS record', 'HTTP message']);
    expect(packetAt({ layers: osi, number: 2 }).map((part) => part.name)).toEqual([
      'Ethernet header',
      'IP header',
      'TCP header',
      'TLS record',
      'HTTP message',
    ]);
  });

  it('marks only the header the selected layer adds', () => {
    const added = packetAt({ layers: osi, number: 3 }).filter((part) => part.added);
    expect(added.map((part) => part.name)).toEqual(['IP header']);
  });

  it('marks nothing for a layer that adds no header', () => {
    expect(packetAt({ layers: osi, number: 5 }).some((part) => part.added)).toBe(false);
  });

  it('uses the four TCP/IP rows', () => {
    const tcpip = layersFor({ model: 'tcpip' });
    expect(packetAt({ layers: tcpip, number: 3 }).map((part) => part.name)).toEqual(['IP header', 'TCP header', 'HTTP message']);
  });
});
