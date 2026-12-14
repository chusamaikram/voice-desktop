use serde::Serialize;

/// Dictation lifecycle. Rust owns this; the UI only renders it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Idle,
    /// Mic opening; server connection in flight.
    Connecting,
    /// Mic live. Audio may still be buffering until the server is ready.
    Recording,
    /// Mic closed; waiting for the final transcript.
    Finalizing,
    /// Server is running the LLM.
    Enhancing,
    /// Pasting into the focused app.
    Inserting,
    Success,
    Error,
    Cancelled,
}

impl Phase {
    pub fn can_start(self) -> bool {
        matches!(
            self,
            Phase::Idle | Phase::Success | Phase::Error | Phase::Cancelled
        )
    }

    /// Mic is (or is about to be) capturing.
    pub fn is_capturing(self) -> bool {
        matches!(self, Phase::Connecting | Phase::Recording)
    }

    pub fn is_terminal(self) -> bool {
        matches!(self, Phase::Success | Phase::Error | Phase::Cancelled)
    }
}

pub fn can_transition(from: Phase, to: Phase) -> bool {
    use Phase::*;
    matches!(
        (from, to),
        (Idle | Success | Error | Cancelled, Connecting)
            | (Connecting, Recording)
            | (Connecting | Recording, Finalizing)
            | (Finalizing, Enhancing)
            | (Finalizing | Enhancing, Inserting)
            | (Inserting, Success)
            // nothing was said
            | (Finalizing | Enhancing, Idle)
            | (Connecting | Recording | Finalizing | Enhancing | Inserting, Error)
            | (Connecting | Recording | Finalizing | Enhancing, Cancelled)
            | (Success | Error | Cancelled, Idle)
    )
}

#[cfg(test)]
mod tests {
    use super::Phase::*;
    use super::*;

    #[test]
    fn happy_path_instant() {
        let path = [
            Idle, Connecting, Recording, Finalizing, Inserting, Success, Idle,
        ];
        for w in path.windows(2) {
            assert!(can_transition(w[0], w[1]), "{:?} -> {:?}", w[0], w[1]);
        }
    }

    #[test]
    fn happy_path_enhanced() {
        let path = [
            Idle, Connecting, Recording, Finalizing, Enhancing, Inserting, Success,
        ];
        for w in path.windows(2) {
            assert!(can_transition(w[0], w[1]));
        }
    }

    #[test]
    fn cannot_start_while_busy() {
        for p in [Connecting, Recording, Finalizing, Enhancing, Inserting] {
            assert!(!p.can_start());
            assert!(!can_transition(p, Connecting));
        }
        for p in [Idle, Success, Error, Cancelled] {
            assert!(p.can_start());
        }
    }

    #[test]
    fn cannot_cancel_during_paste_or_skip_steps() {
        assert!(!can_transition(Inserting, Cancelled));
        assert!(!can_transition(Idle, Recording));
        assert!(!can_transition(Recording, Inserting));
        assert!(!can_transition(Idle, Success));
    }

    #[test]
    fn every_active_phase_can_fail() {
        for p in [Connecting, Recording, Finalizing, Enhancing, Inserting] {
            assert!(can_transition(p, Error));
        }
    }
}
