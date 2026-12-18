import argparse
import json
import requests
from secrets import HASURA_AUTH

ACTIVITY_LOG_QUERY = """
query ComponentTagsQuery {
  moped_activity_log(where: {record_type: {_eq: "moped_proj_component_tags"}}) {
    activity_id
    created_at
    description
    record_project_id
    record_id
    record_data
    operation_type
    record_type
    updated_by
  }
}
"""

def make_hasura_request(*, query, variables, env):
    """Fetch data from hasura

    Args:
        query (str): the hasura query
        env (str): the environment name, which will be used to access secrets

    Raises:
        ValueError: If no data is returned

    Returns:
        dict: Hasura JSON response data
    """
    admin_secret = HASURA_AUTH["hasura_graphql_admin_secret"][env]
    endpoint = HASURA_AUTH["hasura_graphql_endpoint"][env]
    headers = {
        "X-Hasura-Admin-Secret": admin_secret,
        "content-type": "application/json",
    }
    payload = {"query": query, "variables": variables}
    res = requests.post(endpoint, json=payload, headers=headers)
    res.raise_for_status()
    data = res.json()
    try:
        return data["data"]
    except KeyError:
        raise ValueError(data)


def main(env):
    activities = make_hasura_request(query=ACTIVITY_LOG_QUERY, env=env, variables=None)[
        "moped_activity_log"
    ]

    print(len(activities))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "-e",
        "--env",
        type=str,
        choices=["local", "staging", "prod"],
        default="local",
        help=f"Environment",
    )

    args = parser.parse_args()

    main(args.env)
