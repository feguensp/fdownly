//! Passive feedback from HTTP segment workers. No probes, addresses or file metadata.
use super::{ConnectionLimiter, RateLimiter};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::time::Duration;
use tokio::sync::watch;
use tokio::time::Instant;

const WINDOW: Duration = Duration::from_secs(5);
const FLOOR: u64 = 64 * 1024;

#[derive(Default)]
pub(super) struct Samples {
    enabled: AtomicBool,
    bytes: AtomicU64,
    stalls: AtomicU64,
}

impl Samples {
    pub fn enabled(&self) -> bool {
        self.enabled.load(Relaxed)
    }

    pub fn observe(&self, bytes: u64, stalled: bool) {
        self.bytes.fetch_add(bytes, Relaxed);
        if stalled {
            self.stalls.fetch_add(1, Relaxed);
        }
    }

    fn take(&self) -> (u64, u64) {
        (self.bytes.swap(0, Relaxed), self.stalls.swap(0, Relaxed))
    }
}

#[derive(Default)]
struct Controller {
    baseline: u64,
    pressure: u8,
    stable: u8,
    caps: Option<(u64, u32)>,
}

impl Controller {
    fn update(&mut self, speed: u64, stalls: u64, active: u32) {
        if active == 0 {
            *self = Self::default();
            return;
        }
        // A throughput drop alone can be a file ending or the user setting a
        // lower limit. Require network waits in two consecutive windows.
        let slow = stalls >= 2 || (stalls > 0 && speed < self.baseline * 3 / 4);
        if slow {
            self.stable = 0;
            self.pressure += 1;
            if self.pressure == 2 {
                self.pressure = 0;
                let (rate, count) = self.caps.unwrap_or((self.baseline.max(speed), active));
                if rate > 0 {
                    self.caps = Some(((rate * 3 / 4).max(FLOOR), (count.min(active) / 2).max(1)));
                }
            }
        } else {
            self.pressure = 0;
            if speed == 0 {
                return;
            }
            if let Some((rate, count)) = self.caps {
                self.stable += 1;
                if self.stable >= 6 {
                    self.caps = None;
                    self.stable = 0;
                    self.baseline = speed;
                } else if self.stable.is_multiple_of(2) {
                    self.caps = Some((rate + rate / 4, count + 1));
                }
            } else {
                self.baseline = if self.baseline == 0 {
                    speed
                } else {
                    (3 * self.baseline + speed) / 4
                };
            }
        }
    }
}

/// The manager owns the only sender. Dropping it stops the task, including
/// when disabled, where the receiver waits without a periodic wakeup.
pub(super) fn start(connections: ConnectionLimiter, rate: RateLimiter) -> watch::Sender<bool> {
    let (tx, mut rx) = watch::channel(false);
    tokio::spawn(async move {
        let samples = &connections.samples;
        let mut controller = Controller::default();
        let mut last = Instant::now();
        loop {
            let previous = controller.caps;
            tokio::select! {
                change = rx.changed() => {
                    if change.is_err() { break; }
                    samples.enabled.store(*rx.borrow_and_update(), Relaxed);
                    samples.take();
                    controller = Controller::default();
                }
                _ = tokio::time::sleep(WINDOW), if samples.enabled() => {
                    let (bytes, stalls) = samples.take();
                    let elapsed = last.elapsed().as_secs_f64();
                    if elapsed > 10.0 {
                        controller = Controller::default();
                    } else {
                        controller.update((bytes as f64 / elapsed) as u64, stalls, connections.active());
                    }
                }
            }
            last = Instant::now();
            if previous != controller.caps {
                connections.set_adaptive(controller.caps);
                rate.set_adaptive(controller.caps.map(|(speed, _)| speed))
                    .await;
            }
        }
    });
    tx
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn live_controller_releases_caps_on_disable() {
        let connections = ConnectionLimiter::default();
        let rate = RateLimiter::unlimited();
        let switch = start(connections.clone(), rate);
        let stop = AtomicBool::new(false);
        let mut permits = Vec::new();
        for _ in 0..4 {
            permits.push(
                connections
                    .acquire("https://example.org/file", &stop, &stop)
                    .await
                    .unwrap(),
            );
        }
        assert!(!connections.samples.enabled());
        switch.send(true).unwrap();
        tokio::time::timeout(Duration::from_secs(18), async {
            while connections.adaptive_cap().is_none() {
                if connections.samples.enabled() {
                    connections.samples.observe(100_000, true);
                }
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
        })
        .await
        .unwrap();
        assert_eq!(connections.adaptive_cap().unwrap().1, 2);
        assert_eq!(connections.active(), 4);
        assert!(tokio::time::timeout(
            Duration::from_millis(50),
            connections.acquire("https://example.org/next", &stop, &stop)
        )
        .await
        .is_err());
        switch.send(false).unwrap();
        let _next = tokio::time::timeout(
            Duration::from_secs(1),
            connections.acquire("https://example.org/next", &stop, &stop),
        )
        .await
        .unwrap()
        .unwrap();
        assert_eq!(connections.adaptive_cap(), None);
        assert!(!connections.samples.enabled());
    }

    #[test]
    fn old_connection_settings_default_to_manual() {
        let mut limits: fdownly_types::ConnectionLimits =
            serde_json::from_str(r#"{"max_total":5,"max_per_host":2}"#).unwrap();
        assert!(!limits.adaptive);
        limits.adaptive = true;
        let restored: fdownly_types::ConnectionLimits =
            serde_json::from_str(&serde_json::to_string(&limits).unwrap()).unwrap();
        assert_eq!(limits, restored);
    }

    #[test]
    fn needs_repeated_stalls_then_recovers() {
        let mut c = Controller::default();
        c.update(1_000_000, 0, 8);
        c.update(400_000, 1, 8);
        assert_eq!(c.caps, None);
        c.update(400_000, 1, 8);
        assert_eq!(c.caps, Some((750_000, 4)));
        for _ in 0..2 {
            c.update(700_000, 0, 4);
        }
        assert_eq!(c.caps, Some((937_500, 5)));
        for _ in 0..4 {
            c.update(900_000, 0, 5);
        }
        assert_eq!(c.caps, None);
    }

    #[test]
    fn idle_resets_and_slow_transfers_alone_do_not_trigger() {
        let mut c = Controller::default();
        c.update(900_000, 0, 2);
        for _ in 0..5 {
            c.update(10_000, 0, 2);
        }
        assert_eq!(c.caps, None);
        for _ in 0..20 {
            c.update(10_000, 3, 2);
        }
        assert_eq!(c.caps, Some((FLOOR, 1)));
        c.update(0, 0, 0);
        assert_eq!(c.caps, None);
    }
}
