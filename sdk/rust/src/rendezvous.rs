//! Mach-port rendezvous: how a child process gets the app's IOSurface.
//!
//! IOSurfaces cross process boundaries as Mach send rights, and Mach rights
//! can only travel inside Mach messages. The app therefore:
//!
//! 1. registers a per-process name with launchd (`bootstrap_check_in`), the
//!    same technique Chromium's `MachPortRendezvousServer` uses;
//! 2. passes that name to the child in `SIMLAB_SURFACE_SERVICE`;
//! 3. answers each request message with the current surface's port.
//!
//! The child looks the name up (`bootstrap_look_up`), sends a request carrying
//! a reply port, and receives `{port, generation, width, height}` back.
//!
//! Nothing here listens on a network port, and the name is only reachable by
//! processes in the same user session.

use std::ffi::{CString, c_char};
use std::mem::size_of;

use mach2::bootstrap::{bootstrap_check_in, bootstrap_look_up, bootstrap_port};
use mach2::kern_return::KERN_SUCCESS;
use mach2::mach_port::{mach_port_allocate, mach_port_deallocate, mach_port_mod_refs};
use mach2::message::{
    MACH_MSG_PORT_DESCRIPTOR, MACH_MSG_TIMEOUT_NONE, MACH_MSG_TYPE_COPY_SEND, MACH_MSG_TYPE_MAKE_SEND_ONCE,
    MACH_MSG_TYPE_MOVE_SEND, MACH_MSG_TYPE_MOVE_SEND_ONCE, MACH_MSGH_BITS, MACH_MSGH_BITS_COMPLEX, MACH_RCV_MSG,
    MACH_RCV_TIMEOUT, MACH_SEND_MSG, MACH_SEND_TIMEOUT, mach_msg, mach_msg_body_t, mach_msg_header_t,
    mach_msg_port_descriptor_t,
};
use mach2::port::{MACH_PORT_NULL, MACH_PORT_RIGHT_RECEIVE, mach_port_t};
use mach2::traps::mach_task_self;

use crate::surface::{SharedSurface, SurfaceError};

/// Message ids, so a stray message on the port is recognisable.
const REQUEST_ID: i32 = 0x5349_4d00; // "SIM\0"
const REPLY_ID: i32 = REQUEST_ID + 1;

/// How long either side waits for the other before giving up.
const TIMEOUT_MS: u32 = 2_000;

#[derive(Debug, thiserror::Error)]
pub enum RendezvousError {
    #[error("service name contains a NUL byte")]
    BadName,
    #[error("bootstrap_check_in({name}) failed with {code:#x}")]
    CheckIn { name: String, code: i32 },
    #[error("bootstrap_look_up({name}) failed with {code:#x}")]
    LookUp { name: String, code: i32 },
    #[error("mach_port_allocate failed with {0:#x}")]
    Allocate(i32),
    #[error("mach_msg send failed with {0:#x}")]
    Send(i32),
    #[error("mach_msg receive failed with {0:#x}")]
    Receive(i32),
    #[error("unexpected reply (id {id:#x}, descriptors {descriptors})")]
    BadReply { id: i32, descriptors: u32 },
    #[error(transparent)]
    Surface(#[from] SurfaceError),
}

/// Surfaces per grant: the program renders into one while the app shows
/// the other (double buffering).
pub const BUFFERS: usize = 2;

/// What the app hands out: a pair of same-sized surfaces, plus the
/// generation so the child knows whether they are newer than its own.
#[derive(Debug, Clone)]
pub struct SurfaceGrant {
    pub surfaces: [SharedSurface; BUFFERS],
    pub generation: u32,
}

impl SurfaceGrant {
    /// Allocates a pair of `width` x `height` surfaces.
    pub fn new(width: u32, height: u32, generation: u32) -> Result<Self, SurfaceError> {
        Ok(Self {
            surfaces: [SharedSurface::new(width, height)?, SharedSurface::new(width, height)?],
            generation,
        })
    }

    pub fn size(&self) -> (u32, u32) {
        (self.surfaces[0].width(), self.surfaces[0].height())
    }
}

// ---------------------------------------------------------------------------
// Wire format. Mach messages are `#pragma pack(4)` C structs; every field here
// is 4-byte sized so `repr(C)` gives the identical layout.
// ---------------------------------------------------------------------------

#[repr(C)]
struct RequestMsg {
    header: mach_msg_header_t,
}

#[repr(C)]
struct ReplyMsg {
    header: mach_msg_header_t,
    body: mach_msg_body_t,
    surfaces: [mach_msg_port_descriptor_t; BUFFERS],
    generation: u32,
    width: u32,
    height: u32,
}

/// Receive buffers need room for the kernel-appended trailer (at most 68
/// bytes); 256 spare bytes keeps us clear of `MACH_RCV_TOO_LARGE`.
#[repr(C)]
struct RecvBuffer<T> {
    msg: T,
    trailer: [u8; 256],
}

impl<T> RecvBuffer<T> {
    fn zeroed() -> Self {
        // SAFETY: both message structs are plain integers; all-zero is valid.
        unsafe { std::mem::zeroed() }
    }
}

fn header(bits: u32, size: usize, remote: mach_port_t, local: mach_port_t, id: i32) -> mach_msg_header_t {
    mach_msg_header_t {
        msgh_bits: bits,
        msgh_size: size as u32,
        msgh_remote_port: remote,
        msgh_local_port: local,
        msgh_voucher_port: MACH_PORT_NULL,
        msgh_id: id,
    }
}

/// Releases one send right. Errors are ignored: this is cleanup.
pub fn deallocate_port(port: mach_port_t) {
    if port != MACH_PORT_NULL {
        // SAFETY: releasing a right this task owns; a stale name only errors.
        unsafe { mach_port_deallocate(mach_task_self(), port) };
    }
}

fn destroy_receive_right(port: mach_port_t) {
    if port != MACH_PORT_NULL {
        // SAFETY: dropping the receive right this task allocated.
        unsafe { mach_port_mod_refs(mach_task_self(), port, MACH_PORT_RIGHT_RECEIVE, -1) };
    }
}

/// A unique service name for this process, e.g. `dev.simlab.surface.1234`.
pub fn service_name_for_pid(pid: u32) -> String {
    format!("dev.simlab.surface.{pid}")
}

// ---------------------------------------------------------------------------
// Server (the app)
// ---------------------------------------------------------------------------

/// The app's end: owns the receive right registered under `name`.
pub struct RendezvousServer {
    name: String,
    port: mach_port_t,
}

impl RendezvousServer {
    /// Registers `name` with launchd and takes the receive right for it.
    pub fn check_in(name: &str) -> Result<Self, RendezvousError> {
        let c_name = CString::new(name).map_err(|_| RendezvousError::BadName)?;
        let mut port: mach_port_t = MACH_PORT_NULL;
        // SAFETY: valid C string and out-pointer; `bootstrap_port` is the
        // process's bootstrap send right set up by libSystem.
        let code = unsafe { bootstrap_check_in(bootstrap_port, c_name.as_ptr() as *const c_char, &mut port) };
        if code != KERN_SUCCESS {
            return Err(RendezvousError::CheckIn {
                name: name.to_owned(),
                code,
            });
        }
        tracing::info!(name, port, "surface rendezvous registered");
        Ok(Self {
            name: name.to_owned(),
            port,
        })
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    /// Answers requests forever on the calling thread. `current` returns the
    /// surface to hand out; `on_granted` runs after a successful reply, so the
    /// app knows which generation the child now renders into.
    pub fn serve(&self, current: impl Fn() -> Option<SurfaceGrant>, on_granted: impl Fn(&SurfaceGrant)) -> ! {
        loop {
            match self.serve_one(&current) {
                Ok(Some(grant)) => on_granted(&grant),
                Ok(None) => {}
                Err(error) => tracing::warn!(%error, "rendezvous request failed"),
            }
        }
    }

    fn serve_one(&self, current: &impl Fn() -> Option<SurfaceGrant>) -> Result<Option<SurfaceGrant>, RendezvousError> {
        let mut buf = RecvBuffer::<RequestMsg>::zeroed();
        // SAFETY: the buffer is large enough for a request plus trailer.
        let code = unsafe {
            mach_msg(
                &mut buf.msg.header,
                MACH_RCV_MSG,
                0,
                size_of::<RecvBuffer<RequestMsg>>() as u32,
                self.port,
                MACH_MSG_TIMEOUT_NONE,
                MACH_PORT_NULL,
            )
        };
        if code != KERN_SUCCESS {
            return Err(RendezvousError::Receive(code));
        }

        // The kernel swaps the ports: `remote` is now the send-once right the
        // child made for its reply port.
        let reply_to = buf.msg.header.msgh_remote_port;
        if buf.msg.header.msgh_id != REQUEST_ID || reply_to == MACH_PORT_NULL {
            deallocate_port(reply_to);
            tracing::warn!(id = buf.msg.header.msgh_id, "ignoring unknown rendezvous message");
            return Ok(None);
        }

        let Some(grant) = current() else {
            // No surface yet: dropping the send-once right wakes the child
            // with a send-once notification, which it treats as "try again".
            deallocate_port(reply_to);
            return Ok(None);
        };

        // Fresh send rights, moved into the message so this side keeps none.
        let ports = grant.surfaces.each_ref().map(SharedSurface::create_mach_port);
        let descriptor = |name| mach_msg_port_descriptor_t {
            name,
            pad1: 0,
            pad2: 0,
            disposition: MACH_MSG_TYPE_MOVE_SEND as u8,
            type_: MACH_MSG_PORT_DESCRIPTOR as u8,
        };
        let (width, height) = grant.size();
        let mut reply = ReplyMsg {
            header: header(
                MACH_MSGH_BITS_COMPLEX | MACH_MSGH_BITS(MACH_MSG_TYPE_MOVE_SEND_ONCE, 0),
                size_of::<ReplyMsg>(),
                reply_to,
                MACH_PORT_NULL,
                REPLY_ID,
            ),
            body: mach_msg_body_t {
                msgh_descriptor_count: BUFFERS as u32,
            },
            surfaces: ports.map(descriptor),
            generation: grant.generation,
            width,
            height,
        };
        // SAFETY: a fully initialised complex message of the declared size.
        let code = unsafe {
            mach_msg(
                &mut reply.header,
                MACH_SEND_MSG | MACH_SEND_TIMEOUT,
                size_of::<ReplyMsg>() as u32,
                0,
                MACH_PORT_NULL,
                TIMEOUT_MS,
                MACH_PORT_NULL,
            )
        };
        if code != KERN_SUCCESS {
            // On a failed send the rights were not consumed.
            ports.into_iter().for_each(deallocate_port);
            deallocate_port(reply_to);
            return Err(RendezvousError::Send(code));
        }
        tracing::debug!(generation = grant.generation, "surface granted");
        Ok(Some(grant))
    }
}

impl Drop for RendezvousServer {
    fn drop(&mut self) {
        destroy_receive_right(self.port);
    }
}

// ---------------------------------------------------------------------------
// Client (the native program)
// ---------------------------------------------------------------------------

/// Asks the app registered under `service` for its current shared surface.
pub fn request_surface(service: &str) -> Result<SurfaceGrant, RendezvousError> {
    let c_name = CString::new(service).map_err(|_| RendezvousError::BadName)?;
    let task = unsafe { mach_task_self() };

    let mut server: mach_port_t = MACH_PORT_NULL;
    // SAFETY: valid C string and out-pointer.
    let code = unsafe { bootstrap_look_up(bootstrap_port, c_name.as_ptr() as *const c_char, &mut server) };
    if code != KERN_SUCCESS {
        return Err(RendezvousError::LookUp {
            name: service.to_owned(),
            code,
        });
    }

    let mut reply_port: mach_port_t = MACH_PORT_NULL;
    // SAFETY: out-pointer to a local.
    let code = unsafe { mach_port_allocate(task, MACH_PORT_RIGHT_RECEIVE, &mut reply_port) };
    if code != KERN_SUCCESS {
        deallocate_port(server);
        return Err(RendezvousError::Allocate(code));
    }

    let result = exchange(server, reply_port);
    destroy_receive_right(reply_port);
    deallocate_port(server);
    result
}

fn exchange(server: mach_port_t, reply_port: mach_port_t) -> Result<SurfaceGrant, RendezvousError> {
    let mut request = RequestMsg {
        header: header(
            MACH_MSGH_BITS(MACH_MSG_TYPE_COPY_SEND, MACH_MSG_TYPE_MAKE_SEND_ONCE),
            size_of::<RequestMsg>(),
            server,
            reply_port,
            REQUEST_ID,
        ),
    };
    // SAFETY: a fully initialised simple message.
    let code = unsafe {
        mach_msg(
            &mut request.header,
            MACH_SEND_MSG | MACH_SEND_TIMEOUT,
            size_of::<RequestMsg>() as u32,
            0,
            MACH_PORT_NULL,
            TIMEOUT_MS,
            MACH_PORT_NULL,
        )
    };
    if code != KERN_SUCCESS {
        return Err(RendezvousError::Send(code));
    }

    let mut buf = RecvBuffer::<ReplyMsg>::zeroed();
    // SAFETY: the buffer fits a reply plus the largest trailer.
    let code = unsafe {
        mach_msg(
            &mut buf.msg.header,
            MACH_RCV_MSG | MACH_RCV_TIMEOUT,
            0,
            size_of::<RecvBuffer<ReplyMsg>>() as u32,
            reply_port,
            TIMEOUT_MS,
            MACH_PORT_NULL,
        )
    };
    if code != KERN_SUCCESS {
        return Err(RendezvousError::Receive(code));
    }

    let reply = &buf.msg;
    let is_complex = reply.header.msgh_bits & MACH_MSGH_BITS_COMPLEX != 0;
    let descriptors = if is_complex {
        reply.body.msgh_descriptor_count
    } else {
        0
    };
    let ports_ok = reply.surfaces.iter().all(|d| d.type_ == MACH_MSG_PORT_DESCRIPTOR as u8);
    if reply.header.msgh_id != REPLY_ID || descriptors != BUFFERS as u32 || !ports_ok {
        return Err(RendezvousError::BadReply {
            id: reply.header.msgh_id,
            descriptors,
        });
    }

    let ports = reply.surfaces.map(|d| d.name);
    let opened = ports.map(SharedSurface::from_mach_port);
    ports.into_iter().for_each(deallocate_port);
    let [a, b] = opened;
    Ok(SurfaceGrant {
        surfaces: [a?, b?],
        generation: reply.generation,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    /// The full request/reply cycle inside one process: launchd registration,
    /// look-up, a complex message carrying the port, and IOSurface lookup.
    #[test]
    fn grants_surface_through_bootstrap_service() {
        let name = format!("{}.test.{}", service_name_for_pid(std::process::id()), line!());
        let server = RendezvousServer::check_in(&name).expect("check in");

        let pair = SurfaceGrant::new(64, 32, 7).expect("surfaces");
        let expected_ids = pair.surfaces.each_ref().map(SharedSurface::id);
        let granted = Arc::new(Mutex::new(Vec::new()));
        {
            let granted = Arc::clone(&granted);
            std::thread::spawn(move || {
                server.serve(
                    move || Some(pair.clone()),
                    move |grant| granted.lock().unwrap().push(grant.generation),
                )
            });
        }

        let grant = request_surface(&name).expect("request");
        assert_eq!(grant.generation, 7);
        assert_eq!(grant.surfaces.each_ref().map(SharedSurface::id), expected_ids);
        assert_ne!(expected_ids[0], expected_ids[1], "two distinct buffers");
        assert_eq!(grant.size(), (64, 32));

        // Second request works too (the server loops).
        let again = request_surface(&name).expect("second request");
        assert_eq!(again.surfaces[1].id(), expected_ids[1]);
        std::thread::sleep(std::time::Duration::from_millis(50));
        assert_eq!(*granted.lock().unwrap(), vec![7, 7]);
    }

    #[test]
    fn unknown_service_is_a_lookup_error() {
        let err = request_surface("dev.simlab.surface.does-not-exist").unwrap_err();
        assert!(matches!(err, RendezvousError::LookUp { .. }), "{err}");
    }
}
