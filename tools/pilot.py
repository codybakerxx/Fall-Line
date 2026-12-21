"""Build the compact flight rig in Blender 4.3+.

Run blender -b -t 2 -P tools/pilot.py from the project root. The near and
mobile versions share their pattern so animation and cloth anchors stay
identical when the runtime swaps geometry. Optional -- path/to/output.glb.
"""
from pathlib import Path
import runpy

runpy.run_path(str(Path(__file__).with_name('pilot-hi.py')), init_globals={'COMPACT': True})
