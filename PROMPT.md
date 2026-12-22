# Prompts

## 2026-11-30

- I want to create a gui sim lab where I can test algorithms, materials, graphics effects, simulations, etc.
- This will be sort of rough structure of the app -
	- There will be a page of the main experiments. It will have a thumbnail and a title. The thumbnail could be any image of the output of the sub types within the main experiment.
	- On clicking on the main experiment, we get to see a page where all the different algorithms or subtypes are listed with a thumbnail of the output of that experiment and a title underneath it.
	- On clicking on the algorithm it will show two more panes, one for the code of the algorithm and other for the output.
	- An example could be of a water rendering experiment. On clicking on the water rendering experiment, it will again show different algorithms for rendering water. Clicking on any of these algorithms will show the code for that algorithm and the output of that algorithm.
- The outputs can be dynamic or still depending on the algorithm. For example, in the above water example, it could be the water being rendered in motion.
- The algorithm language can be anything suitable for that algorithm. For example, it could be python, c, c++, rust etc
- Try and make a plan for this.
- Also show a rough sketch of the app that you are planning.

- Present the plan in a way I can comment on it.

## 2026-12-01

- Is web the best solution here, especially for performance? The experiments would mostly be run on a Mac. For example, concerning the water rendering example again, one of the implementations would be similar to how 3D games render a body of water. I'm not sure if that would be best visible in a web workflow.

- Yes

- Ok, start working.
- I will check out the branch to my Mac and then I will start the session again.
- Wait, but why was the commit blocked?
- Yes, try again now.

## 2026-12-01 (session on the Mac; local date 2026-11-30)

- Continue the Sim Lab work from the cloud session. Read memory/2026-12-01.md and docs/PLAN.md first. Then build and run the P0 prototype on this Mac. Check each of the four pass criteria in the note, and tell me which passed and which failed before starting anything else. Ask me before installing any missing tools.
- Is there a reason you are asking me for commit approval while working? You should commit as required. Also, I want to suggest an alternative to screen recording. You could always save the output to an image and inspect it if required.
- (Screenshot of `git log` showing `Claude-Session:` footers on the cloud session's commits.) Also, you can break up the commits as required. You don't have to put everything in the same commit (unless it makes sense). Also avoid these claude session footers in the commit messages.
- You can strip them, commit to the local branch and then merge to main since we don't have a main yet and then we can push main. After that, just create a new branch if you want, and we'll continue from there.
- Yes, do both
- Yes, do both
- Keep working on the rest of the plan.
- Merge and push
- Anything left from the plan.
- What do you mean by TypeScript sketches?
- * Work on everything that you mentioned.
  * Also make sure to add an instruction in the project's claude file that every main experiment and its algorithms should have an associated readme/explainer/documentation file for it. Also, add it for any current examples if not added already.
- Let's get Tauri cli done first.
- Merge and push
- (Screenshot of the FFT Ocean screen in the app.) There is no way to read the readme or the documentation file in the app.
- Merge and push

## 2026-12-01 (cloud session: planning new experiments)

- Plan on adding some cool experiments in our app. I am guessing we mostly wouldn't have to rebuild the app, but warn me in case we do (since they will just be added in the experiments folder). Let me know once the plan is done, I'll give the go ahead.

## 2026-12-02 (same cloud session)

- (Screenshot of the plan's "Rebuild" section, which listed what the plan avoided so the app need not be rebuilt.) Please don't limit your plan based on this. We are okay with the rebuild if required. I was just inquiring.
- Go ahead with all of it and keep working, I will check everything at the end.
- what is this command for - scripts/check.sh --smoke
- for cloud sessions it makes sense to push by yourself.

## 2026-12-03

- I want to change the config to default the auto compact settings to 1m.
- Will this also work for online sessions?
- Yes, pick a repo
- Why are you auto-selecting for me? You said you were going to allow me to pick. Do it for rubirium and sim-lab both.
- Commit the working tree changes with a sensible message.
- First of all, three different commits for the same logical small unit task seems unnecessary. You just created three different commits because you worked on three different files, although they were logically related. It was a small unit task and could have been combined in one commit.
  * combine those three commits into one commit.
  * merge and resolve the conflicts(it will mostly be reordering the serial order)
  * push
  * Do the same for rubyrium
- Yes, reword it
- Yes, push

## 2026-12-05

- Create a plan to add more interesting experiments.
- (Answers to the plan's questions) Graphics: Black Holes, Sky and Atmosphere, 2D Global Illumination, Image Effects; also think of some interesting 3D experiments, and material experiments (jelly, glass, water on glass etc). Simulation: N-Body Gravity, Cloth, Quantum Wave Packets, Terrain and Erosion; also a wind tunnel, and a sand or snow mound in 3D. Algorithms: Chaos, Maze Generation.
- For materials you just took my options. You did not add any more from your side.
- We can skip quantum wave packets.
- (Plan approved.)
- (Continuing the approved plan: Wave 4, N-Body Gravity.)
- (Continuing the approved plan: Wave 4, Isosurfaces.)
- (Continuing the approved plan: Wave 5, Chaos.)
- (Continuing the approved plan: Wave 5, Maze Generation.)
- (Continuing the approved plan: Wave 5, 3D smoke in Fluid Simulation.)
- Do this task here: “Fix OutputPane rectangle not reported when it moves”
- Yes, merge both
- update the readme with the new experiments
- The tags row in the main page has become too big. Make it collapsible.
- Yes, clean them up (merge the duplicate tags in the experiment files and sort the tag list without regard to capitals).
- Yes, merge it

## 2026-12-06

- Plan to add car physics experiments.
- Can we also incorporate things from how the game BeamNG works? Also, maybe something in terms of how gears work, including manual gear systems, in terms of torque and other things.
- (Comments on the plan) "rigid-body wheels on XPBD joints": let's also add this. "rear-wheel-drive": should we also have something to highlight the difference between rear-wheel drive, front-wheel drive and an all-wheel drive? "Game Car Physics": were some things removed from this section from the last revision?
- (Plan approved.)

## 2026-12-07

- `scripts/check-cloud.sh` stops at the Rust test `seed_shaders_match_their_reference_images` (`app/render/tests/seed_shaders.rs`): `fluid-simulation/gpu-fluid differs from its reference (mean 1.74)`, against `MEAN_TOLERANCE = 1.5`. It fails identically on `main` at commit 6ee1df0, so it predates the car-physics branch. Off the Mac the test renders on SwiftShader's Vulkan driver (the check script points `VK_ICD_FILENAMES` at `/opt/pw-browsers/chromium-*/chrome-linux64/vk_swiftshader_icd.json`) but compares against reference PNGs written on Metal (`app/render/tests/reference/*.png`). A note in `memory/2026-12-01.md` already says references made on a software GPU would not match Metal within 1.5. GPU Fluid is a stateful, many-pass shader (six buffers, one repeated 30 times), so small driver differences can compound. Find out why this one shader drifts (look at the `.actual.png` the test writes beside the reference, then delete it). Then pick a fix that keeps the test meaningful on the Mac, for example a per-algorithm or off-Metal tolerance, or comparing only the not-blank check off the Mac for stateful shaders, and say which you chose and why. Done when `scripts/check-cloud.sh` passes end to end in a cloud session and the Mac check is no weaker than before. Follow the repository's CLAUDE.md, ARCHITECTURE.md and LEARNINGS.md.
- No, just note it in the memory for now. We might think about it in the future.
- Merge it into main
- There can be another level of organizational hierarchy on the main page. We should be able to add new folders to organize the main experiments. The preview for it could be multiple thumbnails(max 4) of the contents inside it, similar to Spotify. For an example, a lot of the related car physics experiments can be organized in the same folder of car physics. Look if there are any other such folders that can be formed.
- (Answers) Storage: one `folders.toml` (recommended). Folders besides Cars: Materials and surfaces, Light and rendering, Simulation, Maths and algorithms.

## 2026-12-08

- I was trying Game Car Physics and noticed a few issues - In Arcade there seems to be some issue with the controls, they are mirrored and possibly other issues. In Raycast Vehicle, the vehicle sometimes falls through the floor and keeps falling.

## 2026-12-22

- (With ten screenshots of a wish list) Plan and work on these. New experiments: Destruction and Fracture ⭐, Bridge Engineering, Magnetism, Inverse Caustics ⭐, Metalworking, Paint and Ink, Camera and Lens Simulation ⭐, Iridescent Materials, 3D Gaussian Splatting, Evolving Creatures ⭐, Artificial Ecosystem, Ant Colonies, Flocking and Crowds, Procedural Plants, Self-Organising Cities, Phantom Traffic Jams, Robotic Arms, Procedural Worlds. Additions to existing ones: Water Rendering ⭐ (a GPU-driven 3D ocean with an orbiting camera, underwater rendering, breaking waves, floating objects), Cloth (self-collision, cutting, tearing, stitching, moving objects, clothing on an articulated body), N-Body Gravity (planetary systems, tidal disruption, other integrators, energy errors drawn), Wind Tunnel ⭐ (3D airflow around cars and wings, live lift and drag, spoilers, ground effect, drafting).
- Merge into main
- Raise a PR instead.
