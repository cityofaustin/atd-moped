"""
Reading and writing for the SRTS migration: the SRTS layer and street network intersections from AGOL, Moped
through Hasura, and each run's output folder. The rules are in srts_rules.py and the GraphQL is in srts_queries.py.
"""

import json
import time
from datetime import datetime
from pathlib import Path

import geopandas as gpd
import pandas as pd
import requests
import shapely
from shapely.geometry import shape

import srts_rules as rules
from hasura_secrets import HASURA
from srts_queries import GET_COMPONENTS

SCRIPT_DIR = Path(__file__).parent
DATA_DIR = SCRIPT_DIR / "data"
OUTPUT_DIR = SCRIPT_DIR / "output"

WGS84 = "EPSG:4326"
# UTM zone 14N, so distances are in meters
METRIC_CRS = "EPSG:32614"

SRTS_SERVICE_URL = (
    "https://services.arcgis.com/0L95CJ0VTaxqcmED/arcgis/rest/services/"
    "Safe_Routes_to_School_Projects_(Read_Only)/FeatureServer"
)
SRTS_LAYER_IDS = {"points": 0, "lines": 1}
CTN_INTERSECTIONS_URL = (
    "https://services.arcgis.com/0L95CJ0VTaxqcmED/arcgis/rest/services/CTN_Intersections_MOPED_FS/FeatureServer/0"
)
CTN_SEGMENTS_URL = (
    "https://services.arcgis.com/0L95CJ0VTaxqcmED/arcgis/rest/services/CTN_Segments_MOPED_FS/FeatureServer/0"
)
AGOL_PAGE_SIZE = 1000
AGOL_TIMEOUT_SECONDS = 60

# Data and Tech Admin, as in toolbox/backfill_complete_srts_ids
SCRIPT_USER_ID = 1
# Activity log event triggers don't retry, so writes go in small batches with a pause between them
WRITE_BATCH_SIZE = 20
SECONDS_BETWEEN_WRITES = 1

MOPED_URLS = {"prod": "https://mobility.austin.gov/moped", "local": "https://localhost:3000/moped"}


def moped_url(env, project_id, project_component_id=None):
    if project_id is None or pd.isna(project_id):
        return None
    url = f"{MOPED_URLS[env]}/projects/{int(project_id)}"
    if project_component_id is None or pd.isna(project_component_id):
        return url
    return f"{url}?tab=map&project_component_id={int(project_component_id)}"


# ---------------------------------------------------------------------------------------------------------------
# AGOL
# ---------------------------------------------------------------------------------------------------------------


def request_agol_json(url, params):
    res = requests.get(url, params=params, timeout=AGOL_TIMEOUT_SECONDS)
    res.raise_for_status()
    data = res.json()
    # AGOL answers most errors with a 200
    if "error" in data:
        raise ValueError(f"AGOL error from {url}: {data['error']}")
    return data


def download_agol_layer(layer_url):
    """
    Returns:
        list: Every feature in a public layer as GeoJSON, with dates as ISO strings rather than epoch milliseconds
    """
    fields = request_agol_json(layer_url, {"f": "json"})["fields"]
    date_fields = [field["name"] for field in fields if field["type"] == "esriFieldTypeDate"]
    expected = request_agol_json(f"{layer_url}/query", {"where": "1=1", "returnCountOnly": "true", "f": "json"})[
        "count"
    ]
    features = []
    while len(features) < expected:
        params = {
            "where": "1=1",
            "outFields": "*",
            "outSR": 4326,
            "orderByFields": "OBJECTID",
            "resultOffset": len(features),
            "resultRecordCount": AGOL_PAGE_SIZE,
            "f": "geojson",
        }
        page = request_agol_json(f"{layer_url}/query", params)["features"]
        if not page:
            break
        features += page
    if len(features) != expected:
        raise ValueError(f"Expected {expected} features from {layer_url} and got {len(features)}")
    for feature in features:
        for field in date_fields:
            if feature["properties"].get(field) is not None:
                feature["properties"][field] = pd.Timestamp(
                    feature["properties"][field], unit="ms", tz="UTC"
                ).isoformat()
    return features


def save_geojson(features, path):
    DATA_DIR.mkdir(exist_ok=True)
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    return path


def download_srts():
    """Save both SRTS layers to one file in data/, so a run can be repeated and reviewed later"""
    features = []
    for name, layer_id in SRTS_LAYER_IDS.items():
        layer = download_agol_layer(f"{SRTS_SERVICE_URL}/{layer_id}")
        print(f"Downloaded {len(layer)} SRTS {name} from AGOL.")
        features += layer
    path = save_geojson(features, DATA_DIR / f"srts_agol_{datetime.now():%Y-%m-%d_%H%M%S}.geojson")
    print(f"Saved the SRTS layer to {path}.")
    return path


def read_srts(path):
    """
    Returns:
        GeoDataFrame: Every SRTS feature, in WGS84, with PROJECT_END_DATE as a UTC timestamp
    """
    srts = gpd.read_file(path)
    # AGOL sends an unused Z value of 0 on every coordinate
    srts["geometry"] = gpd.GeoSeries(shapely.force_2d(srts.geometry.to_numpy()), index=srts.index, crs=srts.crs)
    srts["PROJECT_END_DATE"] = pd.to_datetime(srts["PROJECT_END_DATE"], utc=True, errors="coerce")
    return srts


def feature_key(feature):
    """How a feature is known in this run: its SRTS ID, or its GIS ID when it has no SRTS ID"""
    srts_id = rules.clean_text(feature.get("SRTS_ID"))
    if srts_id:
        return srts_id
    gis_id = rules.format_srts_value("GIS_ID", feature.get("GIS_ID"))
    return f"GIS {gis_id}" if gis_id else f"OBJECTID {int(feature['OBJECTID'])}"


def load_srts(path):
    """
    Returns:
        tuple: Features with an SRTS ID and features without one, each indexed by feature_key, in WGS84
    """
    features = read_srts(path)
    features.index = [feature_key(feature) for feature in features.to_dict("records")]
    with_id = features[features["SRTS_ID"].notna()]
    duplicates = sorted(set(with_id.index[with_id.index.duplicated()]))
    if duplicates:
        raise ValueError(f"SRTS IDs must be unique to match on them. Duplicates: {duplicates}")
    return with_id, features[features["SRTS_ID"].isna()]


def add_srts_source_args(parser):
    parser.add_argument(
        "--source", choices=["file", "agol"], default="file", help="Read SRTS from a saved file or from AGOL"
    )
    parser.add_argument("--srts-file", help="The saved SRTS GeoJSON to read with --source file. Default: the newest.")


def srts_path_from_args(args):
    """Downloads SRTS with --source agol. Otherwise the file given, or the newest one saved in data/."""
    if args.source == "agol":
        return download_srts()
    if args.srts_file:
        return Path(args.srts_file)
    saved = sorted(DATA_DIR.glob("srts_agol_*.geojson"))
    if not saved:
        raise SystemExit("No saved SRTS file in data/. Use --source agol.")
    print(f"Reading the newest saved SRTS file, {saved[-1].name}.")
    return saved[-1]


def load_ctn_layer(name, url):
    """A street network layer that the editor links components to, downloaded once a day"""
    path = DATA_DIR / f"{name}_{datetime.now():%Y-%m-%d}.geojson"
    if not path.exists():
        save_geojson(download_agol_layer(url), path)
    return gpd.read_file(path)


def load_ctn_intersections():
    return load_ctn_layer("ctn_intersections", CTN_INTERSECTIONS_URL)


def load_ctn_segments():
    return load_ctn_layer("ctn_segments", CTN_SEGMENTS_URL)


# ---------------------------------------------------------------------------------------------------------------
# Moped
# ---------------------------------------------------------------------------------------------------------------


def hasura(env, query, variables=None):
    res = requests.post(
        HASURA["HASURA_ENDPOINT"][env],
        json={"query": query, "variables": variables or {}},
        headers={"X-Hasura-Admin-Secret": HASURA["HASURA_ADMIN_SECRET"][env]},
    )
    res.raise_for_status()
    data = res.json()
    if "data" not in data:
        raise ValueError(data)
    return data["data"]


def read_components(env):
    """Every component, indexed by project_component_id, with its geometry in WGS84"""
    rows = hasura(env, GET_COMPONENTS)["component_arcgis_online_view"]
    for row in rows:
        row["geometry"] = shape(row["geometry"]) if row["geometry"] else None
    components = gpd.GeoDataFrame(rows, geometry="geometry", crs=WGS84).set_index("project_component_id", drop=False)
    components["substantial_completion_date"] = pd.to_datetime(
        components["substantial_completion_date"], utc=True, errors="coerce"
    )
    components["project_name_full"] = components["project_name_full"].fillna("")
    return components


def confirm_write(env, action):
    """Writes to staging and prod need the environment's name typed to go ahead"""
    if env == "local":
        return True
    if input(f"{action} on {env}? Type the env name: ") != env:
        print("Canceled.")
        return False
    return True


def write_in_batches(env, mutation, rows, make_variables, label):
    """
    Run a mutation for each batch of rows. A batch that fails is recorded and the rest carry on.

    Args:
        make_variables (function): Takes a batch of rows and returns the mutation's variables
    Returns:
        list: The rows, each with apply_error set to the error or None, and response set to the batch's result
    """
    results = []
    for start in range(0, len(rows), WRITE_BATCH_SIZE):
        batch = rows[start : start + WRITE_BATCH_SIZE]
        try:
            response, error = hasura(env, mutation, make_variables(batch)), None
        except Exception as e:  # Record it and carry on, so one bad batch doesn't stop the rest
            response, error = None, str(e)
            print(f"Error writing {label}: {e}")
        results += [{**row, "apply_error": error, "response": response} for row in batch]
        print(f"Wrote {start + len(batch)} of {len(rows)} {label}.")
        time.sleep(SECONDS_BETWEEN_WRITES)
    return results


# ---------------------------------------------------------------------------------------------------------------
# Output
#
# Each run writes to its own folder, output/<step>/<env>_<time>_<dry_run or applied>, so an applied run's previous
# values are never overwritten, and srts_review_workbook.py can find the latest applied run of each step.
# ---------------------------------------------------------------------------------------------------------------


def make_run_dir(step, env, apply):
    run_dir = OUTPUT_DIR / step / f"{env}_{datetime.now():%Y-%m-%d_%H%M%S}_{'applied' if apply else 'dry_run'}"
    run_dir.mkdir(parents=True)
    return run_dir


def find_latest_run(step, env, applied_only=True):
    """The newest run folder of a step, or None"""
    runs = sorted((OUTPUT_DIR / step).glob(f"{env}_*_{'applied' if applied_only else '*'}"))
    return runs[-1] if runs else None


def write_csv(rows, path, columns=None):
    frame = pd.DataFrame(rows, columns=columns)
    frame = frame.drop(columns=[column for column in ("response",) if column in frame.columns])
    # IDs read as floats when some are blank, so keep them whole
    for column in frame.columns:
        if column.endswith("_id") and pd.api.types.is_float_dtype(frame[column]):
            frame[column] = frame[column].astype("Int64")
    frame.to_csv(path, index=False)
