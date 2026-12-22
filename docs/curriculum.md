# Curriculum

The station list for every line. Slugs are final, because lessons link to each other by URL. A lesson's URL is `/<line>/<slug>/`.

`#` is the value of `sidebar.order`. "Also on" is the `interchange` list. "Express" is the `express` stop number. "Widget" names a widget from `docs/design.md` that the lesson embeds.

Each writer owns the lessons in their block and one glossary file. The "must cover" column is the floor. A writer adds whatever else a reader needs to understand the station.

## Network

Writer N1 owns stations 1 to 8 and `src/content/glossary/network-a.yaml`. The sample lesson for station 1 already exists with `network.yaml`. N1 keeps and improves both.

Writer N2 owns stations 9 to 16 and `src/content/glossary/network-b.yaml`.

Writer N3 owns stations 17 to 19 and `src/content/glossary/network-c.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `ip-addresses` | IP addresses | IPv4 and IPv6, public and private ranges, loopback, link-local, static and dynamic addresses, why a home address changes | | | |
| 2 | `cidr-and-subnets` | CIDR and subnets | Prefix length, subnet mask, counting addresses, `/32` and `/0`, splitting a range | CidrExplorer | cloud | |
| 3 | `ports-and-sockets` | Ports and sockets | Well-known ports, ephemeral ports, a socket as address plus port, listening, `localhost:3000` | | | |
| 4 | `layers` | The network layers | OSI and TCP/IP models, encapsulation, which layer each tool and device works at, "layer 4" and "layer 7" | LayerStack | | |
| 5 | `tcp-and-udp` | TCP and UDP | Three-way handshake, reliability, connection reset, when UDP is used, QUIC in one paragraph | | | |
| 6 | `dns` | DNS | Resolvers, root, TLD and authoritative servers, A, AAAA, CNAME, TXT, MX and NS records, TTL, caching, reverse DNS, `/etc/hosts` | | | 1 |
| 7 | `routing-and-gateways` | Routing and gateways | Route tables, default gateway, hops, `traceroute`, round-trip time, latency by distance | | | |
| 8 | `nat` | NAT | Source and destination NAT, how many machines share one public address, port translation, what the other side sees | NatEgress | cloud | |
| 9 | `ingress-and-egress` | Ingress and egress | The two directions of traffic, how the words are used for firewalls, clusters and clouds, inbound versus outbound rules | | kubernetes, security | |
| 10 | `http` | HTTP | Methods, status code families, headers, HTTP/1.1 connection limits, HTTP/2 multiplexing, HTTP/3, keep-alive | | | |
| 11 | `tls-and-certificates` | TLS and certificates | The handshake, SNI, certificate chains, certificate authorities, trust stores, expiry, Let's Encrypt, what the padlock proves | | security | 2 |
| 12 | `proxies` | Forward and reverse proxies | The two kinds, `X-Forwarded-For`, `X-Forwarded-Host`, the `Host` header, the dev-server proxy as a comparison | | | |
| 13 | `cdn` | CDNs and the edge | Points of presence, origin, cache keys, cache headers, purging, static assets versus API calls | | | 3 |
| 14 | `load-balancers` | Load balancers | Layer 4 and layer 7, health checks, algorithms, sticky sessions, TLS termination | | cloud | 4 |
| 15 | `vpn-and-tunnels` | VPNs and tunnels | Full and split tunnels, site-to-site and client VPNs, WireGuard and OpenVPN, local tunnels such as ngrok and Cloudflare Tunnel | | | |
| 16 | `ssh` | SSH and port forwarding | Key pairs, `known_hosts`, the SSH config file, local port forwarding, jump hosts, git over SSH versus HTTPS | | security | |
| 17 | `nginx` | nginx as a reverse proxy | What nginx is and where it sits, `server` and `location` blocks, `proxy_pass`, upstreams and load balancing, TLS termination, the forwarded headers it sets, `allow` and `deny`, reading the access and error logs, `nginx -t` and reload, how the ingress-nginx controller relates to plain nginx | | kubernetes | |
| 18 | `caddy` | Caddy and automatic HTTPS | The Caddyfile and site blocks, request matchers, `handle`, `handle_path`, `redir`, `rewrite`, `respond` and `route`, the fixed directive order and the rules it can silently skip, `remote_ip` and `trusted_proxies`, load balancing and health checks, how automatic HTTPS gets a certificate, running it in Compose, `caddy validate`, `caddy adapt` and reload, when to pick Caddy or nginx | | containers | |
| 19 | `local-tunnels` | Local tunnels | Why a tunnel needs no inbound rule, quick tunnels and named tunnels, `cloudflared` config with ingress rules and a public hostname, ngrok agent and reserved domains, putting access control in front, keeping a tunnel running, what a corporate proxy with TLS inspection does to a tunnel, when a tunnel is the wrong tool | | security | |

## Containers

Writer C1 owns all stations and `src/content/glossary/containers.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `what-is-a-container` | What a container is | Processes, namespaces, cgroups, containers versus virtual machines, the container runtime | | | |
| 2 | `images-and-layers` | Images and layers | Layers, tags, digests, the build cache, why `latest` is risky | | | |
| 3 | `dockerfile` | Writing a Dockerfile | Each instruction, multi-stage builds, base images, a Node.js app as the example, `.dockerignore` | | | |
| 4 | `registries` | Registries | Push and pull, public and private registries, authentication, image names in full | | delivery | |
| 5 | `running-containers` | Running containers | `docker run`, `exec`, `logs`, environment variables, restart policies, exit codes | | | |
| 6 | `container-networking` | Container networking | The bridge network, port publishing, container-to-container names, host networking | PortMapping | network | |
| 7 | `volumes` | Volumes and storage | The writable layer, bind mounts, named volumes, why data vanishes | | | |
| 8 | `compose` | Docker Compose | Services, networks, volumes, a web app plus a database as the example | | | |
| 9 | `image-security` | Image security | Base image CVEs, scanners, minimal images, non-root users, multi-architecture images, SBOMs | | security | |

## Kubernetes

Writer K1 owns stations 1 to 10 and `src/content/glossary/kubernetes-a.yaml`.

Writer K2 owns stations 11 to 21 and `src/content/glossary/kubernetes-b.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `why-kubernetes` | Why Kubernetes exists | What it solves, desired state, reconciliation, what it does not do | | | |
| 2 | `cluster-architecture` | Cluster architecture | Control plane, API server, etcd, scheduler, controllers, nodes, kubelet, container runtime | | | |
| 3 | `kubectl` | kubectl and kubeconfig | Contexts, namespaces flag, `get`, `describe`, `logs`, `exec`, `apply`, `port-forward`, output formats | | | |
| 4 | `pods` | Pods | Containers in a pod, pod IP, lifecycle, phases, labels and selectors | | | |
| 5 | `deployments` | Deployments | ReplicaSets, replicas, rolling updates, `rollout status` and `undo` | | | |
| 6 | `ingress` | Ingress | Ingress resources, ingress controllers, host and path rules, path types, TLS, annotations | IngressRouter | network | 5 |
| 7 | `services` | Services | ClusterIP, NodePort, LoadBalancer, selectors, endpoints, `port` and `targetPort` | ServiceTypes | | 6 |
| 8 | `cluster-dns` | Cluster DNS | CoreDNS, `<service>.<namespace>.svc.cluster.local`, short names, calling a Service from a pod | | network | |
| 9 | `gateway-api` | Gateway API | GatewayClass, Gateway, HTTPRoute, how it differs from Ingress | | | |
| 10 | `namespaces` | Namespaces | Isolation by name, resource quotas, what a namespace does not isolate | | | |
| 11 | `config-and-secrets` | ConfigMaps and Secrets | Environment variables and mounted files, base64 is not encryption, external secret stores | | identity | |
| 12 | `health-and-resources` | Probes, requests and limits | Liveness, readiness and startup probes, CPU and memory requests and limits, OOMKilled | | | |
| 13 | `scaling` | Scaling | Horizontal Pod Autoscaler, cluster autoscaling, what triggers each | | | |
| 14 | `workload-types` | StatefulSets, DaemonSets and Jobs | When each fits, CronJobs | | | |
| 15 | `storage` | Persistent storage | PersistentVolumes, claims, storage classes | | | |
| 16 | `pod-networking` | Pod networking | CNI plugins, every pod gets an IP, kube-proxy, how a Service address reaches a pod | | network | 7 |
| 17 | `network-policies` | Network policies | Default allow, default deny, ingress and egress rules, pod and namespace selectors, mapping callers before locking down | NetworkPolicyPlayground | security | |
| 18 | `rbac` | RBAC and ServiceAccounts | Roles, ClusterRoles, bindings, ServiceAccounts, `kubectl auth can-i` | | identity | |
| 19 | `helm` | Helm | Charts, releases, values files, `upgrade --install`, `template`, rollback | | delivery | |
| 20 | `service-mesh` | Service mesh | Sidecars, mutual TLS between pods, traffic metrics, when a mesh is worth it | | security | |
| 21 | `troubleshooting-pods` | Troubleshooting pods | Pending, ImagePullBackOff, CrashLoopBackOff, restarts, events, a step-by-step method | | operations | |

## Cloud

Writer A1 owns stations 1 to 8 and `src/content/glossary/cloud-a.yaml`.

Writer A2 owns stations 9 to 15 and `src/content/glossary/cloud-b.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `cloud-basics` | Cloud basics | IaaS, PaaS, SaaS, managed services, the shared responsibility model, consoles and CLIs | | | |
| 2 | `regions-and-zones` | Regions and zones | Regions, availability zones, latency and failure, data residency | | | |
| 3 | `vpc` | Virtual private clouds | A private network in the cloud, address ranges, default VPCs | | | |
| 4 | `subnets-and-route-tables` | Subnets and route tables | Public and private subnets, route tables, internet gateways | | network | |
| 5 | `nat-gateways-and-egress-ips` | NAT gateways and egress IPs | How private machines reach the internet, static egress addresses, giving a partner your IP | NatEgress | network | 8 |
| 6 | `security-groups-and-nacls` | Security groups and network ACLs | Stateful and stateless rules, rule order, inbound and outbound, referencing another group | FirewallSimulator | security | |
| 7 | `cloud-load-balancers` | Cloud load balancers | Application and network load balancers, listeners, target groups, where a WAF attaches | | | |
| 8 | `private-connectivity` | Private connectivity | VPC peering, transit hubs, private endpoints and PrivateLink | | | |
| 9 | `hybrid-and-on-prem` | Hybrid and on-prem | Site-to-site VPN, dedicated links, customer-hosted deployments, virtual desktops, what you cannot reach from outside | | | |
| 10 | `managed-kubernetes` | Managed Kubernetes | EKS, GKE and AKS, what the provider runs, node groups, how cluster access is granted | | kubernetes | |
| 11 | `cloud-iam` | Cloud IAM | Principals, policies, roles, assuming a role, identity and resource policies, reading an AccessDenied error | | identity | |
| 12 | `instance-metadata` | The metadata service | The link-local metadata address, instance credentials, why it is guarded | | security | |
| 13 | `object-storage` | Object storage | Buckets, objects, public access blocks, presigned URLs as credentials | | | |
| 14 | `infrastructure-as-code` | Infrastructure as code | Terraform, state, plan and apply, drift | | delivery | |
| 15 | `audit-logs` | Audit logs | Who did what and when, cloud audit trails, retention, using them in an investigation | | operations | |

## Security

Writer S1 owns stations 1 to 10 and `src/content/glossary/security-a.yaml`.

Writer S2 owns stations 11 to 21 and `src/content/glossary/security-b.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `thinking-about-security` | Thinking about security | Confidentiality, integrity, availability, threat models, attack surface, defence in depth, least privilege, blast radius | | | |
| 2 | `firewalls` | Firewalls | Stateful and stateless, rule order, default deny, layers 3, 4 and 7, host and network firewalls | FirewallSimulator | network | |
| 3 | `ip-allowlisting` | IP allowlisting | Inbound and outbound allowlists, why the address must be static, shared address ranges, why a home address fails, allowlists as one layer and not the only one | CidrExplorer | network, cloud | 9 |
| 4 | `waf` | Web application firewalls | What a WAF inspects, managed rule groups, rule order, exempting one rule versus allowing everything, finding which rule sent a 403 | | | |
| 5 | `ddos-and-rate-limiting` | DDoS, bots and rate limiting | Volumetric and application attacks, rate limits, bot detection, user agents, TLS fingerprints | | | |
| 6 | `secure-web-gateways` | Zero trust and secure web gateways | Zero trust, corporate web proxies, TLS inspection, traffic steering, why some traffic skips the proxy | | network | |
| 7 | `encryption` | Encryption | Symmetric and asymmetric keys, hashing, in transit and at rest, key management | | | |
| 8 | `mtls` | Mutual TLS | Client certificates, service-to-service identity, where it is used | | network | |
| 9 | `dns-security` | DNS security | Dangling records, subdomain takeover, DNS rebinding, DNSSEC in one paragraph | | network | |
| 10 | `exposed-admin-tools` | Admin tools and bastions | Dashboards open to the internet, bastion hosts, reaching private tools by port forward | | operations | |
| 11 | `same-origin-cors-csp` | Same-origin policy, CORS and CSP | What each one protects, preflight requests, CSP directives, other security headers | | | |
| 12 | `cookies-and-sessions` | Cookies and sessions | HttpOnly, Secure, SameSite, Domain, session theft, why a copied cURL command is a credential | | identity | |
| 13 | `xss-and-injection` | XSS and injection | Stored, reflected and DOM XSS, template injection, SQL and command injection, escaping and validation | | | |
| 14 | `ssrf` | Server-side request forgery | How it works, the metadata service as target, checking the resolved address, allowlists of hosts | | cloud | |
| 15 | `open-redirects-and-csrf` | Open redirects and CSRF | Unchecked redirect targets, CSRF tokens, SameSite as a defence | | | |
| 16 | `owasp-top-ten` | The OWASP Top Ten | Each category in one paragraph, with a link to the lesson that covers it | | | |
| 17 | `vulnerability-management` | Vulnerability management | CVE, CVSS, SAST, DAST, SCA, penetration tests, triage, false positives, accepted exceptions | | | |
| 18 | `supply-chain` | Supply chain security | Direct and transitive dependencies, lockfiles, typosquatting, waiting before adopting a new release, SBOMs | | delivery | |
| 19 | `ai-and-prompt-injection` | AI agents and prompt injection | Prompt injection, tools as the blast radius, sandboxed code execution, limiting what an agent can reach | | | |
| 20 | `incident-response` | Incident response | Contain, remove, recover, rotating credentials, evidence, the review afterwards | | operations | |
| 21 | `compliance` | Compliance basics | SOC 2, ISO 27001, GDPR, what an auditor asks an engineer for | | | |

## Identity

Writer I1 owns all stations and `src/content/glossary/identity.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `authentication-and-authorization` | Authentication and authorization | The difference, 401 versus 403, factors, multi-factor authentication | | security | |
| 2 | `sessions-and-tokens` | Sessions and tokens | Session cookies, bearer tokens, JWT structure, expiry and refresh | | | |
| 3 | `oauth` | OAuth 2.0 | Roles, the authorization code flow with PKCE, the device code flow, client credentials, scopes | | | |
| 4 | `oidc` | OpenID Connect | ID tokens, claims, discovery, how it sits on OAuth | | | |
| 5 | `saml-and-sso` | SSO and SAML | Identity providers, assertions, enforcing SSO on an organisation, domain restrictions | | | |
| 6 | `api-keys-and-access-tokens` | API keys and access tokens | Personal access tokens, broad versus fine-grained scopes, expiry, Basic auth, app installation tokens | | | |
| 7 | `ssh-keys` | SSH keys | Key types, fingerprints, agents, authorising a key, replacing a revoked key | | network | |
| 8 | `rbac-and-least-privilege` | Roles and least privilege | RBAC, attribute-based control, organisation roles, tenant isolation, wildcard grants | | security | |
| 9 | `secrets-management` | Secrets management | Secret stores, organisation, repository and environment levels, secrets in git history, secret scanning, password vaults | | security | |
| 10 | `rotation-and-revocation` | Rotation and revocation | The difference, the order of steps, why revoking a token does not disable a stolen key | | | |
| 11 | `workload-identity` | Workload identity | Service accounts, OIDC federation from CI to a cloud, short-lived credentials, no stored keys | | cloud, delivery | |
| 12 | `code-signing` | Code signing | Signing keys and certificates, what a signature proves, protecting the key | | delivery | |

## Delivery

Writer D1 owns all stations and `src/content/glossary/delivery.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `environments` | Environments | Development, QA, UAT, staging and production, promotion, configuration per environment | | | |
| 2 | `ci-cd` | CI and CD | Pipelines, stages, artifacts, continuous delivery versus deployment | | | |
| 3 | `github-actions` | GitHub Actions | Workflows, jobs, hosted and self-hosted runners, secrets, the `permissions` block | | | |
| 4 | `building-images-in-ci` | Building images in CI | Build, tag, push, caching, tagging by commit | | containers | |
| 5 | `deploying-to-kubernetes` | Deploying to Kubernetes | Push deploys from a pipeline, pull deploys from inside the cluster, why the choice matters for security | | kubernetes | |
| 6 | `gitops` | GitOps | Argo CD and Flux, git as the source of truth, drift | | | |
| 7 | `rollout-strategies` | Rollout strategies | Rolling, blue-green, canary, when each fits | RolloutStrategies | | |
| 8 | `rollbacks-and-feature-flags` | Rollbacks and feature flags | Rolling back a release, flags as a release tool, the cost of old flags | | | |
| 9 | `pipeline-security` | Pipeline security | Script injection through workflow inputs, token permissions, runner risks, branch rules, required reviews | | security | |
| 10 | `release-management` | Release management | Versions, tags, release branches, hotfixes and cherry-picks | | | |
| 11 | `publishing-packages` | Publishing packages | Registries, read and publish tokens, where config files are read from, publishing without a stored token | | identity | |

## Operations

Writer O1 owns all stations and `src/content/glossary/operations.yaml`.

| # | Slug | Title | Must cover | Widget | Also on | Express |
|---|---|---|---|---|---|---|
| 1 | `observability` | Observability | Logs, metrics and traces, what question each answers | | | |
| 2 | `logging` | Logging | Structured logs, log levels, aggregation, searching, retention. Tools by name: Graylog, the Elastic stack (Elasticsearch and Kibana), Grafana Loki, with a walk through searching one request's logs in Graylog | | | |
| 3 | `metrics-and-dashboards` | Metrics and dashboards | Prometheus scraping and PromQL basics, Grafana data sources, dashboards and panels, counters, gauges and histograms, percentiles, Alertmanager | | | |
| 4 | `tracing` | Tracing | Spans, trace ids, OpenTelemetry, Jaeger and Grafana Tempo, following one request across services | | | |
| 5 | `slos-and-alerting` | SLOs and alerting | SLI, SLO, SLA, error budgets, alerts worth waking for | | | |
| 6 | `debugging-toolkit` | The debugging toolkit | `curl -v`, `dig`, `nslookup`, `traceroute`, `nc`, `openssl s_client`, `tcpdump`, finding your public IP | | network | |
| 7 | `reading-http-errors` | Reading HTTP errors | 401, 403 and 404, then 502, 503 and 504 by hop, who sent the response | StatusTriage | | |
| 8 | `connection-errors` | Connection errors | Refused, timed out, reset, name not resolved, certificate errors, what each rules out | | network | |
| 9 | `performance-and-latency` | Performance and latency | Round trips, request queueing on HTTP/1.1, reading a waterfall, where time goes | | | |
| 10 | `incidents-and-postmortems` | Incidents and postmortems | Roles during an incident, timelines, blameless reviews, action items | | security | |
| 11 | `backups-and-disaster-recovery` | Backups and disaster recovery | RPO and RTO, restore tests, multi-zone and multi-region | | | |

## Express route

Writer X1 owns all pages and `src/content/glossary/express.yaml`.

The express route is the guided tour and the case files. The tour page embeds `RequestJourney` and walks the nine express stops in order, with two or three sentences per stop and a link to the full lesson. Each case file is a generic problem a frontend engineer meets, told as symptom, wrong first guess, how to find the real cause, and the fix. Case files link to the lessons that explain each step. They follow the privacy rule like every other page.

| # | Slug | Title | The point |
|---|---|---|---|
| 1 | `follow-one-request` | Follow one request | The tour of all nine stops. |
| 2 | `a-partner-asks-for-your-ip` | A partner asks for your IP | Outbound allowlisting, finding your egress address, why it must be static. |
| 3 | `only-the-office-may-reach-this` | Only the office may reach this | Inbound allowlisting, why a home address fails, VPN as the answer. |
| 4 | `works-on-my-laptop-times-out-from-the-pod` | It works on my laptop but times out from the pod | Different source address, egress rules, network policies. |
| 5 | `a-403-and-nobody-knows-who-sent-it` | A 403 and nobody knows who sent it | App, WAF or allowlist. Finding which hop answered. Exempting one rule and not all. |
| 6 | `a-502-from-the-ingress` | A 502 from the ingress | Reading 502, 503 and 504, checking endpoints, probes and pods. |
| 7 | `certificate-signed-by-unknown-authority` | Certificate signed by unknown authority | TLS inspection by a corporate proxy, trust stores, what trusting the CA does and does not fix. |
| 8 | `git-works-in-the-browser-but-not-over-ssh` | Git works in the browser but not over SSH | Two protocols, two network paths, two source addresses. |
| 9 | `slow-for-one-customer-only` | Slow for one customer only | An HTTP/1.1 proxy in the path, connection limits, round-trip time. |
| 10 | `a-token-leaked` | A token leaked | Revoke, rotate, check the audit log, find every place the token was used. |
| 11 | `ci-cannot-reach-the-cluster` | CI cannot reach the cluster | Runners without a static address, removed credentials, deploying from inside the network. |
