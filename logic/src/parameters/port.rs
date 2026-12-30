use serde::{Deserialize, Serialize};
use std::{
    net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener, TcpStream},
    str::FromStr,
    time::Duration,
};

use super::{ParameterError, date::arguments, populator::RandomNumberGenerator};

/// The ports which macOS chooses from when an app does not need a specific one
const DEFAULT_RANGE: (u16, u16) = (49152, 65535);
const MAX_ATTEMPTS: usize = 200;

/// A port which is not used on this computer. ex. `?{@port}` or `?{@port[3000,3999]}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct PortParameter {
    pub min: u16,
    pub max: u16,
}

impl FromStr for PortParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let Some(range) = arguments(s, "@port")? else {
            let (min, max) = DEFAULT_RANGE;
            return Ok(Self { min, max });
        };

        let parse = |port: &str| {
            port.trim()
                .parse::<u16>()
                .ok()
                .filter(|port| *port > 0)
                .ok_or(ParameterError::InvalidPort(port.trim().to_string()))
        };
        let (min, max) = range
            .split_once(',')
            .ok_or(ParameterError::InvalidParameter)?;
        let (min, max) = (parse(min)?, parse(max)?);
        if min > max {
            return Err(ParameterError::InvalidMinMax(
                min.to_string(),
                max.to_string(),
            ));
        }
        Ok(Self { min, max })
    }
}

impl PortParameter {
    /// Returns a random port that is free, and is not one of the `used` values.
    ///
    /// If every port that was tried is used, it returns the last one. The command then shows a
    /// clear error, since most programs do so if a port is used.
    pub fn generate_value(&self, rng: &mut dyn RandomNumberGenerator, used: &[String]) -> String {
        let mut port = self.min;
        for _ in 0..MAX_ATTEMPTS {
            port = rng.generate_range(self.min.into(), self.max.into()) as u16;
            if !used.contains(&port.to_string()) && is_free(port) {
                break;
            }
        }
        port.to_string()
    }
}

/// Only uses local addresses, since macOS may otherwise ask whether to allow connections
fn is_free(port: u16) -> bool {
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    // An app which listens on every address does not always prevent others from using a local one
    TcpStream::connect_timeout(&address, Duration::from_millis(50)).is_err()
        && TcpListener::bind(address).is_ok()
        && TcpListener::bind((Ipv6Addr::LOCALHOST, port))
            .map_or_else(|e| e.kind() != std::io::ErrorKind::AddrInUse, |_| true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::ThreadRng;

    #[test]
    fn test_from_str() {
        for (input, min, max) in [
            ("?{@port}", 49152, 65535),
            ("?{@port[3000,3999]}", 3000, 3999),
            ("?{ @port[ 80 , 80 ] }", 80, 80),
        ] {
            assert_eq!(
                PortParameter::from_str(input).unwrap(),
                PortParameter { min, max }
            );
        }
        for input in [
            "?{port}",
            "?{@ports}",
            "?{@port[80]}",
            "?{@port[0,9]}",
            "?{@port[2,1]}",
            "?{@port[1,70000]}",
        ] {
            assert!(PortParameter::from_str(input).is_err(), "{input}");
        }
    }

    #[test]
    fn test_ports_which_are_used_are_not_returned() {
        for ip in ["127.0.0.1", "[::1]"] {
            let Ok(listener) = TcpListener::bind(format!("{ip}:0")) else {
                continue; // There is no IPv6
            };
            let port = listener.local_addr().unwrap().port();
            assert!(!is_free(port), "{ip}");
            drop(listener);
            assert!(is_free(port), "{ip}");
        }
    }

    #[test]
    fn test_ports_in_a_command_are_different() {
        let parameter = PortParameter {
            min: 50100,
            max: 50109,
        };
        let mut used = Vec::new();
        for _ in 0..5 {
            let port = parameter.generate_value(&mut ThreadRng::default(), &used);
            assert!(!used.contains(&port));
            used.push(port);
        }
    }
}
